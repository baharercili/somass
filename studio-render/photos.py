import base64
import hashlib
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageStat


def convert(source, output):
    with Image.open(source) as image:
        image = image.convert('RGB')
        image.save(output, quality=94, subsampling=0, optimize=True)
        thumb = image.copy()
        thumb.thumbnail((200, 240))
        std = ImageStat.Stat(thumb).stddev
        assert max(std) > 8, (source, std)
        print(f'{Path(output).name}  {image.size}  RGB deviation {std}')
        if '-detail' not in Path(output).stem:
            w,h = image.size
            def background_patch(x, y):
                px,py = int(w*x),int(h*y)
                radius = max(2, min(w,h)//200)
                sample = image.crop((px-radius,py-radius,px+radius,py+radius))
                return tuple(round(v,1) for v in ImageStat.Stat(sample).mean)
            samples = [background_patch(x,y) for y in (0.025,0.5,0.975)
                       for x in (0.025,0.975)]
            print(f'BACKGROUND|{Path(output).name}|{samples}')


def export(files):
    for path in map(Path, files):
        raw = path.read_bytes()
        encoded = base64.b64encode(raw).decode('ascii')
        chunks = [encoded[i:i + 3000] for i in range(0, len(encoded), 3000)]
        print('STUDIOFILE|' + '|'.join((path.name, str(len(raw)), hashlib.sha256(raw).hexdigest(), str(len(chunks)))))
        for index, data in enumerate(chunks):
            print(f'STUDIO64|{path.name}|{index:05d}|{data}')


def contact(mode, folder):
    folder = Path(folder)
    files = list(folder.glob('*.jpg'))
    if mode == 'pilot':
        files = [folder / f'{n}{suffix}.jpg' for suffix in ('','-detail') for n in ('07','08','14')]
        cols, cw, ch = 3, 450, 460
    elif mode == 'glass':
        files = [folder / name for name in ('08.jpg','09.jpg','08-detail.jpg')]
        cols, cw, ch = 3, 450, 460
    elif mode == 'final':
        files = sorted(files, key=lambda p: ('-' in p.stem, p.stem))
        assert len(files) == 18, len(files)
        cols, cw, ch = 5, 240, 245
    else:
        raise ValueError(mode)
    height = (len(files)+cols-1)//cols * (ch + 27)
    sheet = Image.new('RGB', (cols*cw, height), '#f0eee9')
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 15)
    except OSError:
        font = ImageFont.load_default()
    for i,path in enumerate(files):
        x, y = (i%cols)*cw, (i//cols)*(ch+27)
        with Image.open(path) as im:
            im.thumbnail((cw-12,ch-8))
            sheet.paste(im, (x+(cw-im.width)//2,y+(ch-im.height)//2))
        draw.text((x+10,y+ch+3),path.stem,font=font,fill='#232623')
    sheet.save(folder.parent/f'{mode}-contact.jpg', quality=89, optimize=True)


if __name__ == '__main__':
    action,*args = sys.argv[1:]
    if action == 'convert':
        convert(*args)
    elif action == 'export':
        export(args)
    elif action == 'contact':
        contact(*args)
    else:
        raise ValueError(action)
