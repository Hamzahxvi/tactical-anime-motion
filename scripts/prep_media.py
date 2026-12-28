#!/usr/bin/env python3
"""
Validates brief.character_png, resizes oversized images to max 1920px height,
detects opaque backgrounds, and computes alpha bounding box metadata so character
heads never clip under TikTok's top UI safe zone (top: 220px).
"""
from __future__ import annotations

import json
import shutil
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path.cwd()
BRIEF_PATH = ROOT / "project" / "brief.json"
MEDIA_DIR = ROOT / "project" / "media"
OUT_META = MEDIA_DIR / "character_meta.json"
OUT_PNG = MEDIA_DIR / "character.png"

MAX_HEIGHT = 1920
TIKTOK_SAFE_TOP = 220
TIKTOK_SAFE_BOTTOM = 420


def analyze_png_with_pillow(src: Path, dst: Path) -> dict:
    from PIL import Image

    with Image.open(src) as img:
        orig_w, orig_h = img.size
        rgba = img.convert("RGBA")

        resized = False
        if rgba.height > MAX_HEIGHT:
            scale = MAX_HEIGHT / float(rgba.height)
            new_w = max(1, int(round(rgba.width * scale)))
            rgba = rgba.resize((new_w, MAX_HEIGHT), Image.Resampling.LANCZOS)
            resized = True

        w, h = rgba.size
        alpha = rgba.getchannel("A")
        bbox = alpha.getbbox()  # (left, top, right, bottom) or None

        # Detect opaque background by checking corners and overall alpha coverage
        corners = [
            alpha.getpixel((0, 0)),
            alpha.getpixel((w - 1, 0)),
            alpha.getpixel((0, h - 1)),
            alpha.getpixel((w - 1, h - 1)),
        ]
        opaque_corners = sum(1 for c in corners if c > 245)
        hist = alpha.histogram()
        total_px = w * h
        transparent_px = sum(hist[:16])
        transparent_ratio = transparent_px / float(max(1, total_px))
        opaque_background_detected = opaque_corners >= 3 and transparent_ratio < 0.05

        MEDIA_DIR.mkdir(parents=True, exist_ok=True)
        rgba.save(dst, format="PNG", optimize=True)

        if bbox is None:
            bbox = (0, 0, w, h)

        left, top, right, bottom = bbox
        head_top_ratio = round(top / float(max(1, h)), 4)
        # Keep head clear of TikTok top safe zone (220px) and feet above bottom caption box
        recommended_offset_y_px = max(220, min(360, int(round(280 - head_top_ratio * 120))))

        return {
            "source": str(src.relative_to(ROOT)).replace("\\", "/") if src.is_relative_to(ROOT) else str(src),
            "output": "project/media/character.png",
            "original_size": {"width": orig_w, "height": orig_h},
            "processed_size": {"width": w, "height": h},
            "resized": resized,
            "opaque_background_detected": opaque_background_detected,
            "transparent_pixel_ratio": round(transparent_ratio, 4),
            "alpha_bbox": {"left": left, "top": top, "right": right, "bottom": bottom},
            "head_top_ratio": head_top_ratio,
            "recommended_offset_y_px": recommended_offset_y_px,
            "safe_zone": {"top": TIKTOK_SAFE_TOP, "bottom": TIKTOK_SAFE_BOTTOM},
        }


def read_png_dimensions_pure(src: Path) -> tuple[int, int, int]:
    data = src.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{src} is not a valid PNG file.")
    ihdr_len = struct.unpack(">I", data[8:12])[0]
    ihdr_type = data[12:16]
    if ihdr_type != b"IHDR" or ihdr_len < 13:
        raise ValueError(f"{src} has an invalid PNG IHDR chunk.")
    w, h, _bit_depth, color_type = struct.unpack(">IIBB", data[16:26])
    return w, h, color_type


def main() -> None:
    if not BRIEF_PATH.exists():
        print(f"Error: {BRIEF_PATH} not found. Run `npm run demo` or create project/brief.json.", file=sys.stderr)
        sys.exit(1)

    brief = json.loads(BRIEF_PATH.read_text(encoding="utf-8"))
    char_ref = brief.get("character_png")
    if not char_ref:
        print("[prep] No character_png specified in project/brief.json; skipping character prep.")
        sys.exit(0)

    src = (ROOT / char_ref).resolve()
    if not src.exists():
        print(f"Error: character_png not found at {src}", file=sys.stderr)
        sys.exit(1)

    try:
        meta = analyze_png_with_pillow(src, OUT_PNG)
    except ImportError:
        w, h, color_type = read_png_dimensions_pure(src)
        has_alpha = color_type in (4, 6)
        if h > MAX_HEIGHT:
            print(
                f"Error: {src.name} is {w}x{h} (> {MAX_HEIGHT}px height). Install Pillow (`pip install pillow`) to resize.",
                file=sys.stderr,
            )
            sys.exit(1)
        MEDIA_DIR.mkdir(parents=True, exist_ok=True)
        if src.resolve() != OUT_PNG.resolve():
            shutil.copy2(src, OUT_PNG)
        meta = {
            "source": char_ref,
            "output": "project/media/character.png",
            "original_size": {"width": w, "height": h},
            "processed_size": {"width": w, "height": h},
            "resized": False,
            "opaque_background_detected": not has_alpha,
            "transparent_pixel_ratio": 0.5 if has_alpha else 0.0,
            "alpha_bbox": {"left": 0, "top": 0, "right": w, "bottom": h},
            "head_top_ratio": 0.0,
            "recommended_offset_y_px": 260,
            "safe_zone": {"top": TIKTOK_SAFE_TOP, "bottom": TIKTOK_SAFE_BOTTOM},
        }

    OUT_META.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    if meta["opaque_background_detected"]:
        print(
            "[prep] WARNING: Opaque background detected on character_png. "
            "Use a transparent cutout PNG for clean 4-layer parallax."
        )
    print(
        f"[prep] Ready: {meta['processed_size']['width']}x{meta['processed_size']['height']} "
        f"(resized={meta['resized']}, offset_y={meta['recommended_offset_y_px']}px) -> {OUT_META.relative_to(ROOT)}"
    )


if __name__ == "__main__":
    main()
