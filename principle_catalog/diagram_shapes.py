"""Small SVG drawing primitives for the static answer diagrams."""

from html import escape
from math import atan2, degrees

INK = "#344e67"
GRAY = "#70859b"
PLATE = "#c9d8e7"
CONCRETE = "#e2e8ef"
BLUE = "#1263b5"
RED = "#b63133"
ORANGE = "#bd5707"
AMBER = "#ffdc98"
PAPER = "#f8fbff"


def path(d, color=INK, width=2, fill="none", *, dashed=False):
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    return (f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{width}"'
            f' stroke-linejoin="round"{dash}/>')


def rect(x, y, w, h, fill=PLATE, color=INK):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{color}" stroke-width="1.6"/>'


def dot(x, y, r, fill=INK, color=INK):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{color}" stroke-width="1.8"/>'


def label(x, y, text, color=INK, size=14):
    return f'<text x="{x}" y="{y}" text-anchor="middle" font-size="{size}" fill="{color}">{escape(text)}</text>'


def arrow(x, y, end_x, end_y, color=INK):
    angle = degrees(atan2(end_y - y, end_x - x))
    return (path(f"M{x} {y}L{end_x} {end_y}", color, 2.5)
            + f'<path transform="translate({end_x} {end_y}) rotate({angle:.2f})" d="M0 0L-9 -4V4Z" fill="{color}"/>')


def pair(left, right):
    return label(91, 24, left) + label(269, 24, right) + path("M180 12V185", PLATE, 1)
