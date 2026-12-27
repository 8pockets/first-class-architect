"""Layout and mechanics shared by the steel lesson illustrations.

The two panels share a 160 by 110 coordinate system. Forces are arrows,
dimensions have ticks and dashed outlines are the reference position.
"""

from math import cos, exp, pi

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    CONCRETE,
    GRAY,
    INK,
    ORANGE,
    PAPER,
    PLATE,
    RED,
    arrow,
    dot,
    label,
    path,
    rect,
)


def move(x, y, drawing):
    return f'<g transform="translate({x} {y})">{drawing}</g>'


def guide(d):
    return path(d, GRAY, 1.5, dashed=True)


def compare(left_title, right_title, left, right, left_label, right_label, note):
    return (
        path("M180 10V177M10 179H350", PLATE, 1)
        + label(90, 23, left_title)
        + label(270, 23, right_title)
        + move(10, 35, left)
        + move(190, 35, right)
        + label(90, 166, left_label, ORANGE)
        + label(270, 166, right_label, ORANGE)
        + label(180, 200, note, INK, 13)
    )


def dimension(x, y, end_x, text):
    return path(f"M{x} {y - 5}v10m0 -5H{end_x}m0 -5v10", ORANGE, 1.6) + label(
        (x + end_x) / 2, y - 7, text, ORANGE, 13
    )


def pull(y, left=39, right=121, *, inward=False):
    if inward:
        return arrow(3, y, left, y, RED) + arrow(157, y, right, y, RED)
    return arrow(left, y, 3, y, BLUE) + arrow(right, y, 157, y, BLUE)


def support(x, y):
    return path(f"M{x} {y}l-9 12h18Z", INK, 1.6, CONCRETE) + path(f"M{x - 14} {y + 14}h28", INK)


def beam(deflection, depth=5):
    return (
        guide("M14 37H146")
        + arrow(80, 0, 80, 32, RED)
        + path(f"M14 37Q80 {37 + 2 * deflection} 146 37", INK, depth)
        + support(14, 40)
        + support(146, 40)
    )


def column(bow=0, width=6):
    return (
        guide("M80 24V88")
        + arrow(80, 0, 80, 23, RED)
        + arrow(80, 110, 80, 88, RED)
        + path(f"M80 24Q{80 + bow * 2} 56 80 88", INK, width)
        + dot(80, 24, 3, PAPER)
        + dot(80, 88, 3, PAPER)
    )


def portal():
    return path("M20 97V25H140V97", INK, 6) + path("M5 99H35M125 99H155", GRAY, 3)


def section(x=80, y=55, width=84, height=78, color=INK):
    top, bottom = y - height / 2, y + height / 2
    return path(f"M{x} {top}V{bottom}", color, 6) + path(
        f"M{x - width / 2} {top}h{width}M{x - width / 2} {bottom}h{width}", color, 10
    )


def axes(vertical, horizontal):
    return (
        path("M32 31V162H338", INK, 1.6)
        + label(84, 20, vertical)
        + label(292, 197, horizontal)
        + label(20, 175, "0", GRAY, 12)
    )


def wave(x, y, length, amplitude, cycles, color, damping=0):
    points = []
    for i in range(121):
        angle = 2 * pi * cycles * i / 120
        dy = amplitude * exp(-angle * damping) * cos(angle)
        points.append(f"{x + length * i / 120:.1f} {y - dy:.1f}")
    return path("M" + "L".join(points), color, 2.4)


def joint():
    return (
        rect(16, 35, 92, 20)
        + rect(52, 55, 92, 20)
        + rect(73, 23, 14, 64, GRAY)
        + rect(63, 22, 34, 13)
        + rect(63, 75, 34, 13)
    )


def seam():
    return rect(12, 39, 136, 41) + path("M59 39Q80 26 101 39L86 80H74Z", ORANGE, 2, AMBER)


def anchors():
    return (
        rect(10, 72, 140, 35, CONCRETE, GRAY)
        + rect(64, 5, 32, 59)
        + rect(32, 64, 96, 8)
        + path("M45 57V97m-6 0h12M115 57V97m-6 0h12", INK, 4)
    )


def slab():
    return rect(12, 12, 136, 24, CONCRETE, GRAY) + section(y=70, width=56, height=58)
