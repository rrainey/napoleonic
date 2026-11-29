#!/usr/bin/env python3
"""
Figures for the Austerlitz rules.

Flat-top even-q hexes, the same neighbor rule as the map. Sample
strengths are diagram values. They are not order-of-battle counters.
The unit legend uses the real piece drawing.
"""

from __future__ import annotations

import importlib.util
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "rules" / "figures"

CREAM = "#f7f1e6"
PAPER = "#fffdf8"
HEX_LINE = "#b7ad98"
INK = "#1a1a1a"
ZONE = "#f0c4b8"
WOODS = "#7eae72"
FRENCH = "#1B4F9C"
RUSSIAN = "#16613C"
AUSTRIAN = "#F2C200"
AUSTRIAN_INK = "#1A1A1A"
WHITE = "#ffffff"

# even-q, even columns down. Order N, NE, SE, S, SW, NW.
EVEN = [(0, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)]
ODD = [(0, -1), (1, -1), (1, 0), (0, 1), (-1, 0), (-1, -1)]


def neighbors(col: int, row: int) -> list[tuple[int, int]]:
    deltas = EVEN if col % 2 == 0 else ODD
    return [(col + dc, row + dr) for dc, dr in deltas]


def adjacent(a: tuple[int, int], b: tuple[int, int]) -> bool:
    return b in neighbors(*a)


def distance(a: tuple[int, int], b: tuple[int, int]) -> int:
    seen = {a}
    queue = [(a, 0)]
    while queue:
        here, steps = queue.pop(0)
        if here == b:
            return steps
        for nxt in neighbors(*here):
            if nxt not in seen:
                seen.add(nxt)
                queue.append((nxt, steps + 1))
    raise RuntimeError(f"no path {a} {b}")


def num(value: float) -> str:
    return f"{value:.2f}".rstrip("0").rstrip(".")


class Board:
    def __init__(self, radius: float) -> None:
        self.r = radius
        self.parts: list[str] = []

    def center(self, col: int, row: int, origin: tuple[float, float]) -> tuple[float, float]:
        x = origin[0] + self.r * 1.5 * col
        y = origin[1] + self.r * math.sqrt(3) * (row + 0.5 * (1 - (col & 1)))
        return x, y

    def polygon(self, col: int, row: int, origin: tuple[float, float], fill: str) -> None:
        cx, cy = self.center(col, row, origin)
        pts = []
        for i in range(6):
            angle = math.radians(60 * i)
            pts.append(f"{num(cx + self.r * math.cos(angle))},{num(cy + self.r * math.sin(angle))}")
        self.parts.append(
            f'<polygon points="{" ".join(pts)}" fill="{fill}" stroke="{HEX_LINE}" '
            f'stroke-width="0.45" stroke-linejoin="round"/>'
        )

    def chip(
        self,
        col: int,
        row: int,
        origin: tuple[float, float],
        field: str,
        ink: str,
        title: str,
        cs: int,
        ma: int,
    ) -> None:
        cx, cy = self.center(col, row, origin)
        w, h = 13.2, 8.4
        x, y = cx - w / 2, cy - h / 2
        self.parts.append(
            f'<rect x="{num(x)}" y="{num(y)}" width="{w}" height="{h}" rx="0.4" '
            f'fill="{field}" stroke="{ink}" stroke-width="0.35"/>'
        )
        self.parts.append(
            f'<text x="{num(cx)}" y="{num(y + 3.15)}" text-anchor="middle" '
            f'font-family="Liberation Sans, sans-serif" font-size="2.7" font-weight="700" '
            f'fill="{ink}">{title}</text>'
        )
        self.parts.append(
            f'<text x="{num(x + 1.1)}" y="{num(y + 7.15)}" '
            f'font-family="Liberation Sans, sans-serif" font-size="3.3" font-weight="700" '
            f'fill="{ink}">{cs}</text>'
        )
        self.parts.append(
            f'<text x="{num(x + w - 1.1)}" y="{num(y + 7.15)}" text-anchor="end" '
            f'font-family="Liberation Sans, sans-serif" font-size="3.3" font-weight="700" '
            f'fill="{ink}">{ma}</text>'
        )

    def label(self, x: float, y: float, text: str, size: float = 3.2, anchor: str = "start", weight: str = "400") -> None:
        self.parts.append(
            f'<text x="{num(x)}" y="{num(y)}" text-anchor="{anchor}" '
            f'font-family="Liberation Sans, sans-serif" font-size="{size}" font-weight="{weight}" '
            f'fill="{INK}">{text}</text>'
        )

    def arrow(self, x1: float, y1: float, x2: float, y2: float, dashed: bool = False) -> None:
        dash = ' stroke-dasharray="1.4 0.9"' if dashed else ""
        self.parts.append(
            f'<line x1="{num(x1)}" y1="{num(y1)}" x2="{num(x2)}" y2="{num(y2)}" '
            f'stroke="{INK}" stroke-width="0.55" marker-end="url(#arrow)"{dash}/>'
        )


def svg_wrap(width: float, height: float, body: list[str]) -> str:
    head = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{num(width)}mm" height="{num(height)}mm" '
        f'viewBox="0 0 {num(width)} {num(height)}">',
        f'<rect width="{num(width)}" height="{num(height)}" fill="{CREAM}"/>',
        '<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" '
        'markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">'
        f'<path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="{INK}"/></marker></defs>',
    ]
    return "\n".join(head + body + ["</svg>"]) + "\n"


def draw_patch(
    board: Board,
    hexes: list[tuple[int, int]],
    origin: tuple[float, float],
    fills: dict[tuple[int, int], str],
) -> None:
    for col, row in hexes:
        board.polygon(col, row, origin, fills.get((col, row), PAPER))


def bounds(hexes: list[tuple[int, int]], radius: float, origin: tuple[float, float]) -> tuple[float, float]:
    board = Board(radius)
    xs: list[float] = []
    ys: list[float] = []
    for col, row in hexes:
        cx, cy = board.center(col, row, origin)
        xs.extend((cx - radius, cx + radius))
        ys.extend((cy - radius * math.sqrt(3) / 2, cy + radius * math.sqrt(3) / 2))
    return max(xs) - min(xs), max(ys) - min(ys)


def figure_combat() -> str:
    # French 5 adjacent to Russian 4 on clear ground. 5:4 rounds to column 1-1.
    attacker = (1, 1)
    defender = (2, 1)
    assert adjacent(attacker, defender)
    assert distance(attacker, defender) == 1
    radius = 12.0
    origin = (16.0, 16.0)
    hexes = []
    for col in range(0, 4):
        for row in range(0, 3):
            hexes.append((col, row))
    board = Board(radius)
    draw_patch(board, hexes, origin, {})
    board.chip(*attacker, origin, FRENCH, WHITE, "Inf", 5, 4)
    board.chip(*defender, origin, RUSSIAN, WHITE, "Inf", 4, 4)
    ax, ay = board.center(*attacker, origin)
    dx, dy = board.center(*defender, origin)
    board.arrow(ax + 6.2, ay - 1.5, dx - 6.2, dy - 1.5)
    board.label(8, 8, "Figure 2. One unit attacks one adjacent unit.", 3.6, weight="700")
    board.label(8, 84, "Attack strength 5. Defense strength 4. The hexes are the same elevation.", 3.0)
    board.label(8, 89, "Not a building or a woods-road hex, so the defense is not doubled.", 3.0)
    board.label(8, 94, "Ratio 5 to 4. The column is 1-1. Ratios round in favor of the defender.", 3.0)
    return svg_wrap(140, 102, board.parts)


def figure_combined() -> str:
    # Each attacker is adjacent to both defenders. 6+6 against 3+3 = column 2-1.
    a1, a2 = (1, 1), (3, 1)
    d1, d2 = (2, 0), (2, 1)
    for attacker in (a1, a2):
        assert adjacent(attacker, d1) and adjacent(attacker, d2)
    radius = 11.5
    origin = (18.0, 22.0)
    hexes = [(col, row) for col in range(0, 5) for row in range(0, 3)]
    board = Board(radius)
    draw_patch(board, hexes, origin, {})
    board.chip(*a1, origin, FRENCH, WHITE, "Inf", 6, 4)
    board.chip(*a2, origin, FRENCH, WHITE, "Inf", 6, 4)
    board.chip(*d1, origin, RUSSIAN, WHITE, "Inf", 3, 4)
    board.chip(*d2, origin, RUSSIAN, WHITE, "Inf", 3, 4)
    board.label(8, 8, "Figure 3. One attack against two defending units.", 3.6, weight="700")
    board.label(8, 92, "Each attacking unit is adjacent to both defending units. One attack is legal.", 3.1)
    board.label(8, 97, "Attack strength 12. Defense strength 6. Same elevation. Column 2-1.", 3.0)
    board.label(8, 104, "If either attacker were not adjacent to one defender, this attack would be illegal.", 3.1)
    return svg_wrap(132, 112, board.parts)


def figure_bombard() -> str:
    gun = (2, 3)
    middle = (2, 2)
    target = (2, 1)
    infantry = (1, 1)
    assert distance(gun, target) == 2
    assert adjacent(gun, middle) and adjacent(middle, target)
    assert adjacent(infantry, target)
    assert not adjacent(infantry, gun)
    assert distance(infantry, gun) > 1
    radius = 10.5
    origin_a = (20.0, 20.0)
    origin_b = (118.0, 20.0)
    hexes = [(col, row) for col in range(1, 4) for row in range(0, 5)]
    board = Board(radius)

    def panel(origin: tuple[float, float], blocked: bool) -> None:
        fills = {middle: WOODS} if blocked else {}
        draw_patch(board, hexes, origin, fills)
        board.chip(*gun, origin, FRENCH, WHITE, "Gun", 3, 3)
        board.chip(*infantry, origin, FRENCH, WHITE, "Inf", 6, 4)
        board.chip(*target, origin, RUSSIAN, WHITE, "Inf", 4, 4)
        gx, gy = board.center(*gun, origin)
        tx, ty = board.center(*target, origin)
        if not blocked:
            board.arrow(gx, gy - 6, tx, ty + 6)
        else:
            mx, my = board.center(*middle, origin)
            board.label(mx, my + 1.1, "woods", 2.6, anchor="middle", weight="700")

    panel(origin_a, False)
    panel(origin_b, True)
    board.label(8, 8, "Figure 4. Bombardment, range two hexes.", 3.6, weight="700")
    board.label(8, 128, "Left. The gun is not in an enemy zone of control. The middle hex is clear. The gun may fire.", 3.0)
    board.label(8, 133, "The infantry is adjacent, so the gun's 3 is added. Attack 9, defense 4. Same elevation. Column 2-1.", 3.0)
    board.label(8, 140, "Right. A woods hex between the gun and the target blocks the bombardment.", 3.0)
    board.label(8, 145, "The adjacent infantry may still attack. The gun does not add its strength.", 3.0)
    return svg_wrap(210, 152, board.parts)


def figure_retreat() -> str:
    # Panel A: one safe hex, occupied by a friend who can displace. Advance into a zone.
    # D (2,1), A (1,1), E (3,1), F (2,2), empty (2,3).
    attacker = (1, 1)
    defender = (2, 1)
    enemy = (3, 1)
    friend = (2, 2)
    displace_to = (2, 3)
    assert adjacent(attacker, defender)
    assert adjacent(enemy, defender)
    assert not adjacent(attacker, enemy)
    assert adjacent(defender, friend)
    assert adjacent(friend, displace_to)
    # Enemy zone covers the vacated hex and does not cover the displacement hex.
    assert defender in neighbors(*enemy)
    assert displace_to not in neighbors(*enemy)
    assert displace_to not in neighbors(*attacker)

    unsafe = []
    for hex_id in neighbors(*defender):
        if hex_id in (attacker, enemy, friend):
            continue
        in_zone = hex_id in neighbors(*attacker) or hex_id in neighbors(*enemy)
        if in_zone:
            unsafe.append(hex_id)
        else:
            raise RuntimeError(f"unexpected safe hex {hex_id}")

    radius = 10.2
    origin = (22.0, 24.0)
    hexes = [(col, row) for col in range(0, 5) for row in range(0, 5)]
    fills = {hex_id: ZONE for hex_id in unsafe}
    # The vacated hex is also in the enemy zone. Tint it lightly under the unit
    # by drawing the zone first; the chip covers the center.
    fills[defender] = ZONE
    board = Board(radius)
    draw_patch(board, hexes, origin, fills)
    board.chip(*attacker, origin, FRENCH, WHITE, "Inf", 6, 4)
    board.chip(*defender, origin, RUSSIAN, WHITE, "Inf", 4, 4)
    board.chip(*enemy, origin, RUSSIAN, WHITE, "Cav", 2, 5)
    board.chip(*friend, origin, RUSSIAN, WHITE, "Inf", 3, 4)

    def c(hex_id: tuple[int, int]) -> tuple[float, float]:
        return board.center(*hex_id, origin)

    dx, dy = c(defender)
    fx, fy = c(friend)
    sx, sy = c(displace_to)
    ax, ay = c(attacker)
    board.arrow(dx, dy + 5.2, fx, fy - 5.2)
    board.arrow(fx + 2.5, fy + 4.5, sx, sy - 5.5)
    board.arrow(ax + 7.4, ay - 1.2, dx - 7.4, dy - 3.2, dashed=True)

    board.label(8, 8, "Figure 5. Retreat, displacement, and advance.", 3.6, weight="700")
    board.label(118, 28, "Pink hex: enemy zone of control.", 3.0)
    board.label(118, 34, "A retreat cannot enter a pink hex.", 3.0)
    board.label(118, 40, "A retreat cannot enter an enemy unit.", 3.0)
    board.label(118, 48, "Solid arrows. The defender retreats", 3.0)
    board.label(118, 53, "onto the friendly unit. That unit", 3.0)
    board.label(118, 58, "displaces one hex to an empty safe hex.", 3.0)
    board.label(118, 66, "Dashed arrow. One attacking unit may", 3.0)
    board.label(118, 71, "advance into the vacated hex. That hex", 3.0)
    board.label(118, 76, "is in an enemy zone of control.", 3.0)
    board.label(118, 82, "Advance into a zone of control is legal.", 3.0)
    board.label(118, 90, "The defender stands in a pink hex.", 3.0)
    board.label(118, 95, "That hex is a zone. It is not a", 3.0)
    board.label(118, 100, "retreat destination for this unit.", 3.0)
    board.label(8, 132, "If the south hex were also in an enemy zone of control, the defender would have no safe hex and would be eliminated.", 3.0)
    return svg_wrap(210, 140, board.parts)


def figure_legend() -> str:
    spec = importlib.util.spec_from_file_location(
        "counters", ROOT / "scripts" / "generate-austerlitz-counters.py"
    )
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)
    spec = importlib.util.spec_from_file_location(
        "setup", ROOT / "scripts" / "generate-austerlitz-setup.py"
    )
    setup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(setup)
    by_id = {piece[0]: piece for piece in setup.PIECES}
    narrow = gen.Face(gen.NARROW_BOLD)
    sans = gen.Face(gen.SANS_BOLD)
    layout = gen.symbol_layout(narrow, sans, [piece[1] for piece in setup.PIECES])

    parts: list[str] = []

    def text(x: float, y: float, body: str, size: float = 3.3, weight: str = "400", anchor: str = "start") -> None:
        parts.append(
            f'<text x="{num(x)}" y="{num(y)}" text-anchor="{anchor}" '
            f'font-family="Liberation Sans, sans-serif" font-size="{size}" font-weight="{weight}" '
            f'fill="{INK}">{body}</text>'
        )

    def leader(x1: float, y1: float, x2: float, y2: float) -> None:
        parts.append(
            f'<line x1="{num(x1)}" y1="{num(y1)}" x2="{num(x2)}" y2="{num(y2)}" '
            f'stroke="{INK}" stroke-width="0.25"/>'
        )

    text(8, 7, "Figure 1. How to read a unit piece.", 4.0, "700")
    text(8, 12, "The large piece is drawn at 2.15 times playing size. A playing piece is a 12.5 mm square.", 3.0)

    # Suchet, scale 2, origin chosen so callouts sit to the right.
    ox, oy, scale = 14.0, 18.0, 2.15
    parts.append(f'<g transform="translate({ox} {oy}) scale({scale})">')
    parts.extend(gen.counter_paths(narrow, sans, by_id["au-fr-suchet"], layout))
    parts.append("</g>")

    def on_piece(px: float, py: float) -> tuple[float, float]:
        return ox + px * scale, oy + py * scale

    # Anchors in the piece's own millimetres. See symbol_layout.
    calls = [
        (6.25, 0.9, 52, 24, "Echelon. XX division, X brigade, III regiment."),
        (10.0, 3.4, 52, 32, "Frame. The icon inside is the unit type."),
        (6.25, 8.35, 52, 40, "Unit name. This name is unique on its side."),
        (6.25, 10.05, 52, 48, "Parent. Printed for a later rule. No effect now."),
    ]
    for px, py, lx, ly, caption in calls:
        ax, ay = on_piece(px, py)
        leader(ax, ay, lx - 1.2, ly - 0.8)
        text(lx, ly, caption, 3.05)

    text(52, 58, "Lower left number: combat strength.", 3.05)
    text(52, 63, "Lower right number: movement allowance.", 3.05)
    text(52, 70, "Saltire: infantry. Slash: cavalry. Disc: artillery.", 3.05)
    text(52, 75, "An artillery park has no echelon mark.", 3.05)

    samples = [
        ("au-fr-nansouty", "Cavalry"),
        ("au-fr-arty-v", "Artillery park"),
        ("au-at-stutterheim", "Austrian"),
        ("au-ru-gd-gren", "Russian regiment"),
    ]
    x = 14.0
    y = 96.0
    for ident, caption in samples:
        parts.append(f'<g transform="translate({x} {y})">')
        parts.extend(gen.counter_paths(narrow, sans, by_id[ident], layout))
        parts.append("</g>")
        text(x + 6.25, y + 16.2, caption, 2.7, anchor="middle")
        x += 28.0

    text(128, 106, "French: white on blue.", 3.0)
    text(128, 111, "Austrian: black on yellow.", 3.0)
    text(128, 116, "Russian: white on green.", 3.0)
    return svg_wrap(188, 124, parts)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    files = {
        "unit-legend.svg": figure_legend(),
        "combat.svg": figure_combat(),
        "combat-combined.svg": figure_combined(),
        "combat-bombardment.svg": figure_bombard(),
        "combat-retreat.svg": figure_retreat(),
    }
    for name, body in files.items():
        path = OUT / name
        path.write_text(body, encoding="utf-8")
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
