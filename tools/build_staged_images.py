"""Build the web-optimised set for the professionally staged Unit 2 photographs.

Usage:
    python tools/build_staged_images.py "<folder containing the staged originals>"

These are the McGrath campaign photographs of the completed Unit 2 (owned by the
developer and cleared for reuse here). Each one replaces an empty-room photograph
in the same slot, so it is cropped to that slot's existing shape (4:3 or 16:9) and
the page layout does not move. Output matches tools/build_images.py: WebP at
480, 720 and 960 px plus the full cropped width.

If higher-resolution originals arrive, drop them in the folder under the same
filenames and re-run. The full-width number in each srcset in index.html may change.
"""
import os
import sys

from PIL import Image

# slug: (original filename, target aspect w/h, vertical anchor 0=top .5=centre 1=bottom,
#        horizontal anchor 0=left .5=centre 1=right)
STAGED = {
    "terrigal-staged-living-room-ocean-view":      ("mcgrath-04-living-room.jpg",    4 / 3, .5, .5),   # Plate 03
    "terrigal-staged-upper-bedroom-ocean-view":    ("mcgrath-13-upper-bedroom.jpg",  16 / 9, .5, .5),  # Plate 04
    "terrigal-staged-dining-kitchen":              ("mcgrath-05-dining-kitchen.jpg", 16 / 9, .9, .5),  # Plate 05: keep the table, trim ceiling
    "terrigal-staged-master-bedroom-ocean-view":   ("mcgrath-09-master-bedroom.jpg", 4 / 3, .5, .5),   # Plate 07
    "terrigal-balcony-outdoor-dining-ocean-view":  ("mcgrath-02-balcony-dining.jpg", 16 / 9, .5, .5),  # Plate 14
}

WIDTHS = (480, 720, 960)
QUALITY = 82

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "img", "photos")


def crop_to(im, aspect, vy, vx):
    w, h = im.size
    if w / h > aspect:   # too wide: trim the sides
        nw = round(h * aspect)
        left = round((w - nw) * vx)
        return im.crop((left, 0, left + nw, h))
    nh = round(w / aspect)  # too tall: trim top and bottom
    top = round((h - nh) * vy)
    return im.crop((0, top, w, top + nh))


def main(src):
    for slug, (name, aspect, vy, vx) in STAGED.items():
        im = crop_to(Image.open(os.path.join(src, name)).convert("RGB"), aspect, vy, vx)
        w, h = im.size
        widths = [x for x in WIDTHS if x < w] + [w]
        for tw in widths:
            out = im if tw == w else im.resize((tw, round(h * tw / w)), Image.LANCZOS)
            out.save(os.path.join(OUT, f"{slug}-{tw}.webp"), "WEBP", quality=QUALITY, method=6)
        srcset = ", ".join(f"assets/img/photos/{slug}-{x}.webp {x}w" for x in widths)
        print(f"{slug:44} {w}x{h}  {srcset}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
