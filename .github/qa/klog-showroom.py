from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import unquote, urlparse
import base64
import io
import re
import shutil

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright


OUT = Path("qa-output")
OUT.mkdir(exist_ok=True)
SHOP = Path("klog-mobler").resolve()
CENTER = ".ksr-object[data-slot='0']"
THUMBS = ".ksr-thumb"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve():
    # Serve only the storefront directory. Preserve its public subpath in the browser.
    class Handler(QuietHandler):
        def translate_path(self, path):
            route = unquote(urlparse(path).path)
            if not route.startswith("/somass/klog-mobler/"):
                return str(SHOP / "_not_found")
            return super().translate_path(route.removeprefix("/somass/klog-mobler"))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(SHOP)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/somass/klog-mobler/"
    finally:
        server.shutdown()
        server.server_close()


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def step(label):
    print("PASS", label, flush=True)


def img_filename(src):
    return Path(urlparse(src).path).name


def active_id(page):
    return img_filename(page.locator(CENTER + " img").get_attribute("src")).split(".")[0]


def select_thumb(page, ident):
    item = page.locator(THUMBS).filter(has=page.locator(f'img[src$="/{ident}.png"]'))
    expect(item).to_have_count(1)
    item.click()
    expect(item).to_have_attribute("aria-pressed", "true")
    expect(page.locator(CENTER + " img")).to_have_attribute("src", re.compile(f"/{ident}\\.png$"))


def center_x(node):
    r = node.bounding_box()
    check(r is not None, f"Missing on-screen bounds for {node}")
    return r["x"] + r["width"] / 2


def pixel_difference(a, b):
    def thumbnail(image):
        return Image.open(io.BytesIO(image)).convert("RGB").resize((180, 120))
    raw = ImageChops.difference(thumbnail(a), thumbnail(b))
    return sum(max(px) > 18 for px in raw.getdata()) / (180 * 120)


def share_preview(path, width, tag):
    with Image.open(path) as image:
        thumb = image.convert("RGB")
        thumb.thumbnail((width, 900))
        output = io.BytesIO()
        thumb.save(output, format="JPEG", quality=47, optimize=True)
    data = base64.b64encode(output.getvalue()).decode("ascii")
    for i in range(0, len(data), 1800):
        print(f"{tag} {i//1800:03} {data[i:i+1800]}", flush=True)


def check_hit(page, selector):
    control = page.locator(selector)
    expect(control).to_be_visible()
    control.scroll_into_view_if_needed()
    info = control.evaluate("""el => {
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      return {x,y,w:r.width,h:r.height,
        clickable:el.contains(document.elementFromPoint(x,y)),
        within:x >= 0 && y >= 0 && x < innerWidth && y < innerHeight};
    }""")
    check(info["within"] and info["clickable"], f"Control {selector} not reachable: {info}")


def verify_glb(page, selector, requests, expected_file):
    view = page.locator(selector)
    expect(view).to_have_attribute("data-state", "ready", timeout=35000)
    href = view.get_attribute("src")
    check(img_filename(href) == expected_file, f"Expected GLB {expected_file}, got {href}")
    check(any(img_filename(url) == expected_file and status == 200 for url, status in requests),
          f"Chrome did not receive HTTP 200 for {expected_file}")
    info = view.evaluate("""v => {
      const canvas = v.shadowRoot.querySelector('canvas');
      const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
      return {ok:!!gl && !gl.isContextLost(), width:canvas?.width, height:canvas?.height,
        draws:v.renderer?.info?.render?.calls, triangles:v.renderer?.info?.render?.triangles};
    }""")
    check(info["ok"] and info["width"] > 50 and info["height"] > 50 and
          info["draws"] > 0 and info["triangles"] > 0, f"3D render failed: {info}")
    return view


def test_desktop(browser, url):
    context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    page = context.new_page()
    page.set_default_timeout(9000)
    requests, errors = [], []
    page.on("response", lambda r: requests.append((r.url, r.status)))
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        response = page.goto(url, wait_until="networkidle")
        check(response.status == 200, f"Storefront response {response.status}")
        expect(page.locator(THUMBS)).to_have_count(15)
        stage = page.locator("#showroom-stage")
        expect(page.locator(CENTER + " img")).to_be_visible()
        check(active_id(page) == "07", "Initial center is not the submitted 07 bookcase")
        panel = page.locator(".ksr-stage")
        panel_box = panel.bounding_box()
        check(abs(center_x(page.locator(CENTER)) - center_x(panel)) < panel_box["width"] * .1,
              "The selected item is displaced from the center of its scene")
        check(center_x(page.locator(".object-sheet")) > panel_box["x"] + panel_box["width"],
              "The desktop product information is not placed to the right of its scene")
        centers = [center_x(page.locator(f".ksr-object[data-slot='{n}']")) for n in (-1,0,1)]
        check(centers[0] < centers[1] < centers[2], f"Side/main positions out of order: {centers}")
        expect(page.locator('#featured-link')).to_be_visible()
        page.screenshot(path=str(OUT/"desktop.png"))
        share_preview(OUT/"desktop.png", 850, "KLOG_DESKTOP")
        before = stage.screenshot()
        page.locator(".ksr-object[data-slot='1']").click()
        check(active_id(page) == "14", "Right-hand product should move Buebro to center")
        after = stage.screenshot()
        delta = pixel_difference(before, after)
        check(delta > .01, f"Scene selection changed only {delta:.2%} of visible pixels")
        page.locator(".ksr-step").first.click()
        check(active_id(page) == "07", "Previous control failed to return to 07")
        page.locator(".ksr-step").first.click()
        check(active_id(page) == "15", "Previous control from 07 failed to select 15")
        page.locator(".ksr-step").last.click()
        check(active_id(page) == "07", "Next control failed to wrap to default 07")
        pane = page.locator(".ksr-stage").bounding_box()
        x, y = pane["x"] + pane["width"] * .60, pane["y"] + pane["height"] * .17
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x-100, y, steps=10)
        page.mouse.up()
        check(active_id(page) == "14", "A leftward pointer drag failed to advance the scene")
        select_thumb(page, "07")
        step(f"Default composition, side-item, drag and two-way scene navigation, {delta:.1%} screen change")

        ids = [img_filename(s).split(".")[0] for s in page.locator(THUMBS+" img").evaluate_all("els => els.map(el => el.src)")]
        check(sorted(ids) == [f"{i:02}" for i in range(1,16)], f"Thumbnail set {ids}")
        for ident in ids:
            select_thumb(page, ident)
        select_thumb(page, "07")
        step("All 15 original product thumbnails change the central item")

        page.locator(".ksr-mode").click()
        viewer = verify_glb(page, ".ksr-live klog-viewer", requests, "07-Kivrimli-Mavi-Kitaplik.glb")
        canvas = viewer.locator("canvas")
        initial = canvas.screenshot()
        canvas.focus()
        canvas.press("ArrowRight")
        rotated = canvas.screenshot()
        check(pixel_difference(initial, rotated) > .001, "Rotating the live model produced no visible change")
        page.screenshot(path=str(OUT/"desktop-3d.png"))
        page.locator(".ksr-mode").click()
        step("Submitted GLB fetched, triangles rendered with WebGL and keyboard rotation changes the image")

        page.locator("#featured-link").click()
        expect(page.locator("#detail[open]")).to_be_visible()
        expect(page.locator("#detail-name")).to_have_text("Blå Bølge")
        page.locator('#detail-thumbs [data-mode="poster"]').click()
        expect(page.locator('#detail-stage[data-mode="poster"] img')).to_be_visible()
        page.locator('#detail-thumbs [data-mode="model"]').click()
        verify_glb(page, "#detail-stage klog-viewer", requests, "07-Kivrimli-Mavi-Kitaplik.glb")
        page.locator("#detail-plus").click()
        page.locator("#add-cart").click()
        expect(page.locator("#cart[open]")).to_be_visible()
        expect(page.locator("#cart-count")).to_have_text("2")
        check("Blå Bølge" in page.locator("#cart").inner_text(), "Bag lacks the selected product")
        page.locator("#bag-07-minus").click()
        expect(page.locator("#cart-count")).to_have_text("1")
        page.reload(wait_until="networkidle")
        expect(page.locator("#cart-count")).to_have_text("1")
        page.locator("#show-cart").click()
        check("Blå Bølge" in page.locator("#cart").inner_text(), "Persisted selection absent after reload")
        page.locator("#cart [data-close]").click()
        step("Product detail, images, quantity change, bag and persistence after reload")

        for key, n in [("shelf",7),("table",5),("seat",3),("all",15)]:
            button = page.locator(f'#filters [data-filter="{key}"]')
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#products .card")).to_have_count(n)
        check(not errors, f"Browser JavaScript exceptions: {errors}")
        check(not [u for u, status in requests if status >= 400 and "/klog-mobler/" in u],
              f"Failed showroom resource requests: {[(u,s) for u,s in requests if s>=400]}")
        step("Four catalog filters return 7, 5, 3 and 15 real items; no storefront resource failures")
    finally:
        if not page.is_closed():
            page.screenshot(path=str(OUT/"desktop-last.png"), timeout=3500)
        context.close()


def test_mobile(browser, url):
    context = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=1,
                                  is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = context.new_page()
    page.set_default_timeout(9000)
    try:
        page.goto(url, wait_until="networkidle")
        page.screenshot(path=str(OUT/"mobile.png"))
        share_preview(OUT/"mobile.png", 360, "KLOG_MOBILE")
        for width in (390,320):
            page.set_viewport_size({"width":width,"height":844})
            page.evaluate("scrollTo(0,0)")
            numbers = page.evaluate("() => [innerWidth,document.documentElement.scrollWidth,document.body.scrollWidth]")
            check(numbers[0] == width and max(numbers[1:]) <= width + 1, f"{width}px horizontal overflow: {numbers}")
            for control in ["#show-cart", "#featured-link", ".ksr-step:first-of-type", ".ksr-mode"]:
                if control == ".ksr-step:first-of-type":
                    for el in page.locator(".ksr-step").all():
                        expect(el).to_be_visible()
                        el.scroll_into_view_if_needed()
                        el.click(trial=True)
                else:
                    check_hit(page, control)
            select_thumb(page, "15")
            select_thumb(page, "07")
        step("390px and 320px mobile layouts fit their viewport and interactive controls remain reachable")
    finally:
        if not page.is_closed():
            page.screenshot(path=str(OUT/"mobile-last.png"), timeout=3500)
        context.close()


with serve() as url, sync_playwright() as pw:
    binary = shutil.which("google-chrome") or shutil.which("chromium")
    check(binary, "System Chrome was not found")
    browser = pw.chromium.launch(executable_path=binary, headless=True,
        args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl","--no-sandbox"])
    try:
        test_desktop(browser, url)
        test_mobile(browser, url)
    finally:
        browser.close()
