"""Derive production-ready images from the supplied media package.

Nothing here generates new art: every output is a crop, pad or resize of a
file in assets/brand or assets/illustrations. Run from the project root:

    python scripts/derive_assets.py

Outputs go to assets/brand/derived, assets/illustrations/empty-states and assets/rooms.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "assets" / "brand"
DERIVED = BRAND / "derived"
ILLUSTRATIONS = ROOT / "assets" / "illustrations"
EMPTY_DIR = ILLUSTRATIONS / "empty-states"
ROOMS_DIR = ROOT / "assets" / "rooms"

# The 4x3 room-tile atlas, row by row. Names match locations.kind in the database.
ROOM_TILE_NAMES = [
    "kitchen", "pantry", "fridge", "freezer",
    "bathroom", "toilet", "utility", "cleaning",
    "hallway", "living", "bedroom", "storage",
]

# The five mascots in empty-states.png, left to right, named by what they show.
# The manifest lists them in a different order; this follows the artwork:
# waving, "?" with basket, open empty cabinet, asleep, magnifier and ladder.
EMPTY_STATE_NAMES = ["idle", "empty-list", "empty-inventory", "nothing-due", "no-results"]

# Generated art carries faint near-transparent specks; ignore them when trimming.
ALPHA_THRESHOLD = 24


def trim(image: Image.Image) -> Image.Image:
    box = image.getchannel("A").point(lambda a: 255 if a > ALPHA_THRESHOLD else 0).getbbox()
    if box is None:
        raise ValueError("image is fully transparent")
    return image.crop(box)


def pad_to_square(image: Image.Image, size: int, content: int) -> Image.Image:
    """Scale `image` so its longest side is `content` px, centre it on a transparent square."""
    scale = content / max(image.size)
    resized = image.resize(
        (max(1, round(image.width * scale)), max(1, round(image.height * scale))),
        Image.Resampling.LANCZOS,
    )
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - resized.width) // 2, (size - resized.height) // 2), resized)
    return canvas


def adaptive_icon() -> None:
    # The supplied foreground covers 944x1001 of 1024 px, so launcher masks crop it.
    # Android keeps a 66 dp circle of the 108 dp layer visible: fit the subject in ~64%.
    source = trim(Image.open(BRAND / "adaptive-icon-foreground.png").convert("RGBA"))
    pad_to_square(source, 1024, 660).save(DERIVED / "adaptive-icon-foreground-safe.png")


def notification_icon() -> None:
    # Android small icon: pure white on transparent; the system tints it.
    source = trim(Image.open(BRAND / "notification-icon.png").convert("RGBA"))
    icon = pad_to_square(source, 96, 72)
    alpha = icon.getchannel("A")
    white = Image.new("RGBA", icon.size, (255, 255, 255, 0))
    white.putalpha(alpha)
    white.save(DERIVED / "notification-icon-96.png")


def splash_mark() -> None:
    # Android 12+ and the iOS storyboard show a centred image on a colour, not
    # full-screen art, so the native splash uses the house alone. The full
    # splash.png artwork is shown in-app while the session loads.
    source = trim(Image.open(BRAND / "adaptive-icon-foreground.png").convert("RGBA"))
    pad_to_square(source, 512, 512).save(DERIVED / "splash-mark.png")


def favicon() -> None:
    Image.open(BRAND / "icon.png").convert("RGB").resize((196, 196), Image.Resampling.LANCZOS).save(
        DERIVED / "favicon-196.png"
    )


def column_runs(alpha: Image.Image, min_gap: int = 12) -> list[tuple[int, int]]:
    """Find horizontal runs of columns that contain opaque pixels."""
    width, height = alpha.size
    pixels = alpha.load()
    filled = [any(pixels[x, y] > ALPHA_THRESHOLD for y in range(0, height, 2)) for x in range(width)]
    runs: list[tuple[int, int]] = []
    start: int | None = None
    gap = 0
    for x, on in enumerate(filled):
        if on:
            if start is None:
                start = x
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                runs.append((start, x - gap + 1))
                start, gap = None, 0
    if start is not None:
        runs.append((start, width))
    return [run for run in runs if run[1] - run[0] > 40]


def empty_states() -> None:
    sheet = Image.open(ILLUSTRATIONS / "empty-states.png").convert("RGBA")
    runs = column_runs(sheet.getchannel("A"))
    if len(runs) != len(EMPTY_STATE_NAMES):
        raise SystemExit(f"expected {len(EMPTY_STATE_NAMES)} mascots, found {len(runs)}: {runs}")
    EMPTY_DIR.mkdir(parents=True, exist_ok=True)
    for stale in EMPTY_DIR.glob("*.png"):
        stale.unlink()
    for name, (left, right) in zip(EMPTY_STATE_NAMES, runs):
        piece = trim(sheet.crop((left, 0, right, sheet.height)))
        side = max(piece.size) + 16
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(piece, ((side - piece.width) // 2, (side - piece.height) // 2), piece)
        canvas.save(EMPTY_DIR / f"{name}.png")
        print(f"empty state {name}: {piece.width}x{piece.height} from x={left}..{right}")


def room_tiles() -> None:
    """Cut each room out of its dark card: flood the card colour from the card's corners."""
    from PIL import ImageDraw

    sheet = Image.open(ROOT / "assets" / "sprites" / "room-tile-atlas.png").convert("RGBA")
    ROOMS_DIR.mkdir(parents=True, exist_ok=True)
    cell_w, top, row_h = sheet.width // 4, 40, (sheet.height - 70) // 3
    for index, name in enumerate(ROOM_TILE_NAMES):
        col, row = index % 4, index // 4
        box = (col * cell_w + 4, top + row * row_h, (col + 1) * cell_w - 4, top + (row + 1) * row_h)
        cell = sheet.crop(box)
        rgb = cell.convert("RGB")
        marker = (255, 0, 255)
        for corner in ((0, 0), (cell.width - 1, 0), (0, cell.height - 1), (cell.width - 1, cell.height - 1),
                       (cell.width // 2, 0), (cell.width // 2, cell.height - 1)):
            ImageDraw.floodfill(rgb, corner, marker, thresh=40)
        pixels_rgb = rgb.load()
        alpha = Image.new("L", cell.size, 0)
        pixels_a = alpha.load()
        # Keep only the largest connected piece: the room. Card noise left by the flood is dropped.
        seen = [[False] * cell.width for _ in range(cell.height)]
        best: list[tuple[int, int]] = []
        for sy in range(cell.height):
            for sx in range(cell.width):
                if seen[sy][sx] or pixels_rgb[sx, sy] == marker:
                    continue
                stack, piece = [(sx, sy)], []
                seen[sy][sx] = True
                while stack:
                    x, y = stack.pop()
                    piece.append((x, y))
                    for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                        if 0 <= nx < cell.width and 0 <= ny < cell.height and not seen[ny][nx] \
                                and pixels_rgb[nx, ny] != marker:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
                if len(piece) > len(best):
                    best = piece
        for x, y in best:
            pixels_a[x, y] = 255
        cell.putalpha(alpha)
        tile = pad_to_square(trim(cell), 256, 248)
        tile.save(ROOMS_DIR / f"{name}.png", optimize=True)
        print(f"room {name}: from {box}")


def main() -> None:
    DERIVED.mkdir(parents=True, exist_ok=True)
    adaptive_icon()
    notification_icon()
    splash_mark()
    favicon()
    empty_states()
    room_tiles()
    for path in sorted(DERIVED.glob("*.png")) + sorted(EMPTY_DIR.glob("*.png")):
        with Image.open(path) as image:
            print(f"{path.relative_to(ROOT)} {image.width}x{image.height} {image.mode}")


if __name__ == "__main__":
    main()
