"""Read-only live checks for the Klog Møbler studio-photo release."""
import io
import os
import re
import shutil
from pathlib import Path
from urllib.parse import urljoin, urlparse

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright

OUT = Path("qa-output")
OUT.mkdir(exist_ok=True)
BASE = "https://baharercili.github.io/somass/klog-mobler/"
RELEASE = os.environ["KLOG_RELEASE"]
CENTER = ".ksr-object[data-slot='0']"
THUMBS = ".ksr-thumb"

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
    item = page.locator(THUMBS).filter(has=page.locator(f'img[src$="/studio/{ident}.jpg"]'))
    expect(item).to_have_count(1)
    item.click()
    expect(item).to_have_attribute("aria-pressed", "true")
    expect(page.locator(CENTER + " img")).to_have_attribute("src", re.compile(f"/{ident}\\.jpg$"))


def center_x(node):
    r = node.bounding_box()
    check(r is not None, f"Missing on-screen bounds for {node}")
    return r["x"] + r["width"] / 2


def pixel_difference(a, b):
    def thumbnail(image):
        return Image.open(io.BytesIO(image)).convert("RGB").resize((180, 120))
    raw = ImageChops.difference(thumbnail(a), thumbnail(b))
    return sum(max(px) > 18 for px in raw.getdata()) / (180 * 120)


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



def photo_request(context, name):
    response = context.request.get(urljoin(BASE, "assets/studio/" + name + ".jpg") + "?qa=" + RELEASE, timeout=30000)
    check(response.status == 200, f"Missing gallery photo {name}: HTTP {response.status}")
    image = Image.open(io.BytesIO(response.body()))
    check(image.format == 'JPEG' and min(image.size) > 300, f"Invalid {name} image {image.format} {image.size}")
    image.verify()
    return response.url


def screenshot(page, name):
    page.screenshot(path=str(OUT / (name + ".png")), timeout=5000)


def assert_photo(locator, ident):
    expect(locator).to_have_attribute("src", re.compile(r"/studio/" + re.escape(ident) + r"\.jpg$"))
    expect(locator).to_be_visible()
    locator.evaluate("im => im.decode()")
    size = locator.evaluate("el => [el.naturalWidth, el.naturalHeight]")
    check(min(size) > 300, f"Undecoded or tiny photo {ident}: {size}")


def detail_mode(page, mode):
    button = page.locator(f"#detail-thumbs [data-mode='{mode}']")
    button.click()
    expect(button).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#detail-stage")).to_have_attribute("data-mode", mode)


def test_desktop(browser):
    context = browser.new_context(viewport={"width":1440, "height":900}, reduced_motion="reduce")
    page = context.new_page()
    page.set_default_timeout(12000)
    requests, errors = [], []
    page.on("response", lambda r: requests.append((r.url, r.status)))
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        response = page.goto(BASE + "?qa=" + RELEASE, wait_until="networkidle", timeout=60000)
        check(response and response.status == 200, "Production storefront unavailable")
        print("PRODUCTION", page.url)
        for ident in [f"{i:02}" for i in range(1,16)] + ["07-detail","08-detail","14-detail"]:
            photo_request(context, ident)
        step("All 18 studio JPEGs served and decoded from live HTTPS URLs")
        stage = page.locator(".ksr-stage")
        expect(page.locator(THUMBS)).to_have_count(15)
        assert_photo(page.locator(CENTER + " img"), "07")
        expect(page.locator("#featured-name")).to_have_text("Blå Bølge")
        check(abs(center_x(page.locator(CENTER)) - center_x(stage)) < stage.bounding_box()["width"] * .1,
              "Primary item is not centered")
        colors = page.evaluate("""() => {
          const q = s => document.querySelector(s);
          const css = (s,p) => getComputedStyle(q(s),p);
          return {
            backdrop:css('.ksr').backgroundColor,
            panel:css('.ksr-display').backgroundColor,
            panelGraphic:css('.ksr-display').backgroundImage,
            pseudoGraphic:css('.ksr-object','::before').backgroundImage,
            pseudoShadow:css('.ksr-object','::before').boxShadow,
            fit:css('.ksr-object[data-slot="0"] img').objectFit
          }
        }""")
        check(colors["backdrop"] == 'rgb(245, 242, 236)' and colors["panel"] == colors["backdrop"],
              f"Scene background {colors}")
        check(colors["panelGraphic"] == colors["pseudoGraphic"] == colors["pseudoShadow"] == 'none' and colors["fit"] == 'contain',
              f"Studio scene contains vignette, cast shadow or crops its photo {colors}")
        expect(page.locator("#products .card-art img")).to_have_count(15)
        urls = page.locator("#products .card-art img").evaluate_all("items => items.map(el=>el.getAttribute('src'))")
        check({url.rsplit('/',2)[-2] for url in urls} == {'studio'} and
              sorted(img_filename(url) for url in urls) == [f"{i:02}.jpg" for i in range(1,16)],
              f"Wrong collection photos: {urls}")
        screenshot(page, "studio-hero")
        stage.locator(".ksr-object[data-slot='1']").hover()
        assert_photo(page.locator(CENTER+" img"), "07")
        stage.locator(".ksr-object[data-slot='1']").click()
        assert_photo(page.locator(CENTER+" img"), "14")
        page.locator(".ksr-step").first.click()
        assert_photo(page.locator(CENTER+" img"), "07")
        pane = stage.bounding_box()
        x,y = pane["x"]+pane["width"]*.60, pane["y"]+pane["height"]*.15
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x-100,y,steps=10)
        page.mouse.up()
        assert_photo(page.locator(CENTER+" img"),"14")
        for i in range(1,16):
            select_thumb(page, f"{i:02}")
            assert_photo(page.locator(CENTER+" img"),f"{i:02}")
        select_thumb(page,"07")
        step("Warm flat showroom, 15 catalog photos and thumbs, centered hero, flank hover/click, steps and swipe")
        page.locator(".ksr-mode").click()
        view = verify_glb(page,".ksr-live klog-viewer",requests,"07-Kivrimli-Mavi-Kitaplik.glb")
        canvas = view.locator("canvas")
        initial = canvas.screenshot()
        canvas.focus()
        canvas.press("ArrowRight")
        check(pixel_difference(initial, canvas.screenshot()) > .001, "Live rotation did not change geometry projection")
        page.locator(".ksr-mode").click()
        step("Inline submitted GLB rendered triangles and responded to keyboard rotation")
        page.locator("#featured-link").click()
        expect(page.locator("#detail[open]")).to_be_visible()
        expect(page.locator("#detail-name")).to_have_text("Blå Bølge")
        detail_mode(page,"poster")
        assert_photo(page.locator("#detail-stage > img"), "07")
        detail_mode(page,"closeup")
        assert_photo(page.locator("#detail-stage > img"), "07-detail")
        screenshot(page,"bookcase-material")
        detail_mode(page,"model")
        verify_glb(page,"#detail-stage > klog-viewer",requests,"07-Kivrimli-Mavi-Kitaplik.glb")
        step("07 full studio shot, actual separate material detail and rendered GLB in gallery")
        page.locator("#detail-plus").click()
        page.locator("#add-cart").click()
        expect(page.locator("#cart[open]")).to_be_visible()
        expect(page.locator("#cart-count")).to_have_text("2")
        check("Blå Bølge" in page.locator("#cart").inner_text(), "Cart missing product 07")
        page.locator("#bag-07-minus").click()
        expect(page.locator("#cart-count")).to_have_text("1")
        page.reload(wait_until="networkidle")
        expect(page.locator("#cart-count")).to_have_text("1")
        page.locator("#show-cart").click()
        check("Blå Bølge" in page.locator("#cart").inner_text(), "Cart missing after reload")
        page.locator("#cart [data-close]").click()
        page.goto(BASE+"?product=14&qa="+RELEASE,wait_until="networkidle")
        expect(page.locator("#detail[open]")).to_be_visible()
        expect(page.locator("#detail-name")).to_have_text("Buebro")
        expect(page.locator("#featured-name")).to_have_text("Buebro")
        detail_mode(page,"poster")
        assert_photo(page.locator("#detail-stage > img"),"14")
        detail_mode(page,"closeup")
        assert_photo(page.locator("#detail-stage > img"),"14-detail")
        step("Cart quantity/persistence, product=14 direct link and Buebro material photo")
        check(not errors,f"Page errors {errors}")
        check(not [(u,s) for u,s in requests if "/klog-mobler/" in u and s>=400],f"Network errors {[(u,s) for u,s in requests if s>=400]}")
    finally:
        if not page.is_closed():
            screenshot(page,"desktop-last")
        context.close()


def test_mobile(browser):
    context = browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, reduced_motion="reduce")
    page = context.new_page()
    page.set_default_timeout(12000)
    try:
        page.goto(BASE+"?qa="+RELEASE,wait_until="networkidle")
        cdps = context.new_cdp_session(page)
        for width in (390,320):
            page.set_viewport_size({"width":width,"height":844})
            page.evaluate("scrollTo(0,0)")
            sizes=page.evaluate("() => [innerWidth,document.documentElement.scrollWidth,document.body.scrollWidth]")
            check(sizes[0]==width and max(sizes[1:])<=width+1,f"Horizontal overflow: {sizes}")
            for el in page.locator(".ksr-step, .ksr-mode").all():
                el.click(trial=True)
            select_thumb(page,"07")
            stage = page.locator(".ksr-stage")
            stage.scroll_into_view_if_needed()
            pane = stage.bounding_box()
            x,y = pane["x"]+pane["width"]*.65,pane["y"]+pane["height"]*.23
            cdps.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
            for i in range(1,8):
                cdps.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x-9*i,"y":y}]})
            cdps.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
            assert_photo(page.locator(CENTER+" img"),"14")
            select_thumb(page,"07")
        screenshot(page,"mobile-showroom")
        step("320px and 390px mobile controls, actual touch swiping and full undistorted photos")
    finally:
        context.close()


with sync_playwright() as pw:
    binary=shutil.which("google-chrome") or shutil.which("chromium")
    check(binary,"System Chrome unavailable")
    browser=pw.chromium.launch(executable_path=binary,headless=True,args=[
        "--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl","--no-sandbox"
    ])
    try:
        test_desktop(browser)
        test_mobile(browser)
    finally:
        browser.close()
