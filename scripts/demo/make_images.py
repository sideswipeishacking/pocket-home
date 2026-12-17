"""Test-kit pictures for trying Pocket Home away from home.

Everything here is made up and marked as DEMO: a receipt from a fictional shop, the front and
back of a fictional product, and a sheet of barcodes (three real ones for the Open Food Facts
lookup, the rest fictional codes from the 200-299 range, which GS1 keeps for in-store use).

Run: python -I scripts/demo/make_images.py  (writes test-kit/*.png)
"""

import datetime
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "test-kit"
DATA = json.loads((Path(__file__).parent / "demo-data.json").read_text(encoding="utf-8"))
FONTS = Path("C:/Windows/Fonts")


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / name), size)


MONO = lambda s: font("consola.ttf", s)  # noqa: E731
MONO_B = lambda s: font("consolab.ttf", s)  # noqa: E731
SANS = lambda s: font("arial.ttf", s)  # noqa: E731
SANS_B = lambda s: font("arialbd.ttf", s)  # noqa: E731

# EAN-13 -----------------------------------------------------------------------------------------
L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"]
G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"]
R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"]
PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]


def check_digit(body: str) -> int:
    s = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(body))
    return (10 - s % 10) % 10


def ean13_bits(code: str) -> str:
    assert len(code) == 13 and code.isdigit() and check_digit(code[:12]) == int(code[12]), code
    first, left, right = int(code[0]), code[1:7], code[7:]
    bits = "101"
    for p, c in zip(PARITY[first], left):
        bits += (L if p == "L" else G)[int(c)]
    bits += "01010"
    for c in right:
        bits += R[int(c)]
    return bits + "101"


def draw_ean13(code: str, module: int = 4, height: int = 160) -> Image.Image:
    bits = ean13_bits(code)
    quiet = 11 * module
    w = len(bits) * module + 2 * quiet
    text_h = 34
    img = Image.new("RGB", (w, height + text_h), "white")
    d = ImageDraw.Draw(img)
    guards = {0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94}
    for i, b in enumerate(bits):
        if b == "1":
            x = quiet + i * module
            h = height + (12 if i in guards else 0)
            d.rectangle([x, 0, x + module - 1, h], fill="black")
    f = MONO(26)
    d.text((quiet - 4 * module, height + 4), code[0], font=f, fill="black", anchor="ra")
    d.text((quiet + 24 * module, height + 4), code[1:7], font=f, fill="black", anchor="ma")
    d.text((quiet + 71 * module, height + 4), code[7:], font=f, fill="black", anchor="ma")
    return img


# Receipt ----------------------------------------------------------------------------------------
def money(cents: int) -> str:
    return f"{cents / 100:.2f}".replace(".", ",")


def receipt() -> Image.Image:
    products = {p["key"]: p for p in DATA["products"]}
    photo = DATA["photoTest"]
    lines = [
        (products["oats"], 1),
        (products["milk"], 2),
        (products["bananas"], 1),
        (photo, 2),
        (products["dishsoap"], 1),
        (products["gouda"], 1),
        (products["tp"], 1),
    ]
    width, pad = 640, 36
    cols = 40
    f, fb = MONO(24), MONO_B(26)
    rows: list[tuple[str, ImageFont.FreeTypeFont, str]] = []

    def row(text: str, fnt=f, align="l"):
        rows.append((text, fnt, align))

    def pair(left: str, right: str, fnt=f):
        space = max(1, cols - len(left) - len(right))
        row(left + " " * space + right, fnt)

    row("PIXEL MARKT", MONO_B(40), "c")
    row("Demo-Filiale 000 · Musterweg 1", f, "c")
    row("*** DEMO / TEST - KEIN ECHTER BELEG ***", fb, "c")
    row("")
    now = datetime.datetime.now()
    row(f"Datum {now:%d.%m.%y}  Uhrzeit {now:%H:%M}")
    row("-" * cols)
    total = 0
    for p, qty in lines:
        price = p["price"]
        line_total = price * qty
        total += line_total
        pair(p["receipt_name"], f"{money(line_total)} A")
        if qty > 1:
            row(f"{qty} x {money(price)}")
    deposit = 25
    pair("PFAND", f"{money(deposit)} B")
    total += deposit
    row("-" * cols)
    pair("SUMME EUR", money(total), fb)
    pair("Bar", money(2000))
    pair("Rückgeld", money(2000 - total))
    pair("MwSt 10%", money(round(total * 0.0909)))
    row("")
    row("DEMO-DATEN: Shop, Preise und", f, "c")
    row("Produkte sind erfunden.", f, "c")
    row("Pocket Home Test-Kit", f, "c")

    line_h = 34
    height = pad * 2 + sum(int(r[1].size * 1.4) for r in rows)
    img = Image.new("RGB", (width, height), (252, 250, 244))
    d = ImageDraw.Draw(img)
    y = pad
    for text, fnt, align in rows:
        if align == "c":
            d.text((width // 2, y), text, font=fnt, fill=(25, 25, 25), anchor="ma")
        else:
            d.text((pad, y), text, font=fnt, fill=(25, 25, 25))
        y += int(fnt.size * 1.4)
    # Torn top and bottom edges.
    teeth = Image.new("L", img.size, 255)
    td = ImageDraw.Draw(teeth)
    for x in range(0, width, 16):
        td.polygon([(x, 0), (x + 8, 7), (x + 16, 0)], fill=0)
        td.polygon([(x, height), (x + 8, height - 7), (x + 16, height)], fill=0)
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.paste(img, (0, 0), teeth)
    print("receipt total", money(total), "lines", len(lines), file=sys.stderr)
    return out


def photo_of(paper: Image.Image, angle: float, background=(92, 78, 64)) -> Image.Image:
    """The receipt lying on a table, slightly turned, with a soft shadow."""
    margin = 120
    bg = Image.new("RGB", (paper.width + 2 * margin, paper.height + 2 * margin), background)
    # Wood-ish stripes.
    d = ImageDraw.Draw(bg)
    for y in range(0, bg.height, 22):
        shade = 8 if (y // 22) % 2 else -6
        d.rectangle([0, y, bg.width, y + 21], fill=tuple(max(0, min(255, c + shade)) for c in background))
    shadow = Image.new("RGBA", bg.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rectangle([margin + 14, margin + 18, margin + paper.width + 14, margin + paper.height + 18], fill=(0, 0, 0, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    bg.paste(shadow, (0, 0), shadow)
    turned = paper.rotate(angle, resample=Image.BICUBIC, expand=True)
    bg.paste(turned, (margin - (turned.width - paper.width) // 2, margin - (turned.height - paper.height) // 2), turned)
    return bg


# Product pack -------------------------------------------------------------------------------------
CREAM, GREEN, DARK = (248, 241, 222), (46, 125, 82), (33, 37, 41)


def demo_band(d: ImageDraw.ImageDraw, w: int, y: int):
    d.rectangle([0, y, w, y + 46], fill=(255, 214, 0))
    d.text((w // 2, y + 23), "DEMO-PRODUKT · NICHT IM HANDEL · TEST-KIT", font=SANS_B(24), fill=DARK, anchor="mm")


def pack_front(p: dict) -> Image.Image:
    w, h = 900, 1100
    img = Image.new("RGB", (w, h), CREAM)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 150], fill=GREEN)
    d.text((w // 2, 78), p["brand"].upper(), font=SANS_B(72), fill="white", anchor="mm")
    d.text((w // 2, 250), p["name"], font=SANS_B(110), fill=DARK, anchor="mm")
    d.text((w // 2, 350), "gekocht · in leichtem Salzwasser", font=SANS(40), fill=DARK, anchor="mm")
    # Pixel chickpeas.
    px = 22
    for cx, cy in [(330, 560), (470, 520), (600, 580), (400, 680), (540, 700)]:
        for gy in range(-3, 4):
            for gx in range(-3, 4):
                if gx * gx + gy * gy <= 10:
                    tone = (226, 186, 120) if gx + gy < 1 else (196, 150, 86)
                    d.rectangle([cx + gx * px, cy + gy * px, cx + gx * px + px - 2, cy + gy * px + px - 2], fill=tone)
    d.text((w // 2, 860), f"{p['pack_size']} ℮", font=SANS_B(64), fill=DARK, anchor="mm")
    d.text((w // 2, 930), f"Abtropfgewicht {p['drained']}", font=SANS(40), fill=DARK, anchor="mm")
    demo_band(d, w, h - 90)
    return img


def pack_back(p: dict) -> Image.Image:
    w, h = 900, 1250
    img = Image.new("RGB", (w, h), CREAM)
    d = ImageDraw.Draw(img)
    x0 = 60
    d.text((x0, 50), f"{p['brand']} {p['name']}, gekocht", font=SANS_B(40), fill=DARK)
    d.text((x0, 115), "Zutaten: " + p["ingredients"] + ".", font=SANS(32), fill=DARK)
    d.text((x0, 165), "Nach dem Öffnen gekühlt lagern und in 2 Tagen verbrauchen.", font=SANS(28), fill=DARK)
    # Nutrition table (EU layout).
    n = p["nutrition"]
    top = 240
    d.rectangle([x0, top, w - x0, top + 64], fill=GREEN)
    d.text((x0 + 18, top + 32), "Nährwerte", font=SANS_B(34), fill="white", anchor="lm")
    d.text((w - x0 - 18, top + 32), "je 100 g", font=SANS_B(34), fill="white", anchor="rm")
    fmt = lambda v: f"{v:.1f}".replace(".", ",")  # noqa: E731
    rows = [
        ("Energie", f"{n['energy_kj']} kJ / {n['energy_kcal']} kcal", False),
        ("Fett", f"{fmt(n['fat'])} g", False),
        ("davon gesättigte Fettsäuren", f"{fmt(n['saturated_fat'])} g", True),
        ("Kohlenhydrate", f"{fmt(n['carbs'])} g", False),
        ("davon Zucker", f"{fmt(n['sugars'])} g", True),
        ("Ballaststoffe", f"{fmt(n['fiber'])} g", False),
        ("Eiweiß", f"{fmt(n['protein'])} g", False),
        ("Salz", f"{fmt(n['salt'])} g", False),
    ]
    y = top + 64
    for label, value, sub in rows:
        d.rectangle([x0, y, w - x0, y + 60], outline=DARK, width=2)
        d.text((x0 + (52 if sub else 18), y + 30), label, font=SANS(32 if not sub else 30), fill=DARK, anchor="lm")
        d.text((w - x0 - 18, y + 30), value, font=SANS_B(32), fill=DARK, anchor="rm")
        y += 60
    d.text((x0, y + 30), f"Eine Portion = {p['serving_size']} g", font=SANS(30), fill=DARK)
    code = draw_ean13(p["barcode"], module=4, height=150)
    img.paste(code, ((w - code.width) // 2, y + 110))
    d.text((x0, h - 150), "Hergestellt für: Pixelhof (fiktive Demo-Marke)", font=SANS(26), fill=DARK)
    demo_band(d, w, h - 90)
    return img


# Barcode sheet ----------------------------------------------------------------------------------
def barcode_sheet() -> Image.Image:
    products = {p["key"]: p for p in DATA["products"]}
    entries = [
        (c["code"], c["what"], "Real product: tests the Open Food Facts lookup (add item)") for c in DATA["offCodes"]
    ]
    for key in ("oats", "milk", "spaghetti", "yogurt"):
        p = products[key]
        entries.append((p["barcode"], p["full_name"] + " (DEMO)", "Already in the demo home: tests quick checkout"))
    pt = DATA["photoTest"]
    entries.append((pt["barcode"], pt["full_name"] + " (DEMO)", "Unknown everywhere: tests front/back photos"))
    cols, cell_w, cell_h = 2, 620, 330
    rows = math.ceil(len(entries) / cols)
    w, h = cols * cell_w + 60, rows * cell_h + 170
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    d.text((30, 30), "Pocket Home test kit: barcodes", font=SANS_B(44), fill=DARK)
    d.text((30, 92), "Scan these from the screen of another device or a printout. DEMO codes are fictional.", font=SANS(26), fill=DARK)
    for i, (code, what, why) in enumerate(entries):
        cx, cy = 30 + (i % cols) * cell_w, 150 + (i // cols) * cell_h
        bc = draw_ean13(code, module=3, height=130)
        img.paste(bc, (cx, cy))
        d.text((cx, cy + 175), what, font=SANS_B(24), fill=DARK)
        d.text((cx, cy + 208), why, font=SANS(22), fill=(80, 80, 80))
    return img


def verify(path: Path, expected: list[str]):
    try:
        import cv2  # noqa: PLC0415
    except ImportError:
        print("cv2 not available, barcodes not verified", file=sys.stderr)
        return
    img = cv2.imread(str(path))
    det = cv2.barcode.BarcodeDetector()
    ok, decoded, _types, _pts = det.detectAndDecodeMulti(img)
    found = sorted(x for x in (decoded or []) if x)
    missing = [c for c in expected if c not in found]
    print(f"{path.name}: decoded {len(found)}, missing {missing}", file=sys.stderr)


def main():
    OUT.mkdir(exist_ok=True)
    paper = receipt()
    flat = Image.new("RGB", paper.size, "white")
    flat.paste(paper, (0, 0), paper)
    flat.save(OUT / "receipt-demo.png")
    photo_of(paper, 3.0).save(OUT / "receipt-demo-photo.jpg", quality=88)
    pt = DATA["photoTest"]
    pack_front(pt).save(OUT / "chickpeas-front-demo.png")
    back = pack_back(pt)
    back.save(OUT / "chickpeas-back-demo.png")
    sheet = barcode_sheet()
    sheet.save(OUT / "barcodes.png")
    verify(OUT / "chickpeas-back-demo.png", [pt["barcode"]])
    expected = [c["code"] for c in DATA["offCodes"]] + [
        p["barcode"] for p in DATA["products"] if p["key"] in ("oats", "milk", "spaghetti", "yogurt")
    ] + [pt["barcode"]]
    verify(OUT / "barcodes.png", expected)


if __name__ == "__main__":
    main()
