#!/usr/bin/env python3
"""
Generates the printable U.S. Letter Rules & Setup Booklet PDF for Austerlitz:
  docs/scenarios/austerlitz/rules-booklet-letter.pdf

Reads dynamically from:
  - packages/engine/src/scenarios/austerlitz/data.json (OOB, setup hexes, parents, victoryConfig)
  - docs/rules/austerlitz.md (canonical rules prose)
  - docs/scenarios/austerlitz/setup.svg (vector deployment diagram)

Renders via headless Google Chrome (--print-to-pdf) for crisp vector text, tables,
and embedded SVG at exact U.S. Letter (8.5 x 11 in = 612 x 792 pt).
"""

from __future__ import annotations

import base64
import html
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_JSON = REPO_ROOT / "packages" / "engine" / "src" / "scenarios" / "austerlitz" / "data.json"
SETUP_SVG = REPO_ROOT / "docs" / "scenarios" / "austerlitz" / "setup.svg"
OUT_PDF = REPO_ROOT / "docs" / "scenarios" / "austerlitz" / "rules-booklet-letter.pdf"


def fmt_hex(h: int | None) -> str:
    if h is None:
        return "—"
    return f"{h:04d}"


def build_oob_table(units: list[dict], parents: list[dict], side: str) -> str:
    parent_by_id = {p["id"]: p for p in parents}
    grouped: dict[str, list[dict]] = {}
    for p in parents:
        if p["side"] == side:
            grouped[p["id"]] = []
    for u in units:
        if u["side"] == side:
            grouped.setdefault(u["parentId"], []).append(u)

    rows_html: list[str] = []
    for pid, ulist in grouped.items():
        p = parent_by_id[pid]
        tier = p["tier"].capitalize()
        rows_html.append(
            f'<tr class="parent-row">'
            f'<td colspan="5"><strong>{html.escape(p["name"])}</strong> '
            f'<span class="parent-meta">({p["startingCs"]} CS · Demor ≥{p["cohesionThreshold"]} · {tier} +{p["demoralizeVp"]}/+{p["shatterVp"]} VP)</span></td>'
            f"</tr>"
        )
        for u in ulist:
            utype = {"infantry": "Inf", "cavalry": "Cav", "artillery": "Art"}.get(u["type"], u["type"])
            if u["setupHex"] is not None:
                deploy = f'<code>{fmt_hex(u["setupHex"])}</code>'
            else:
                deploy = f'<strong>T{u["entryTurn"]}</strong> @ <code>{fmt_hex(u["entryHex"])}</code>'
            rows_html.append(
                f"<tr>"
                f"<td>{html.escape(u['designation'])}</td>"
                f'<td class="c">{html.escape(u.get("echelon") or "")}</td>'
                f'<td class="c">{utype}</td>'
                f'<td class="c"><strong>{u["combatStrength"]}-{u["movementAllowance"]}</strong></td>'
                f'<td class="c">{deploy}</td>'
                f"</tr>"
            )
    return "\n".join(rows_html)


def build_html(data: dict, setup_svg_text: str) -> str:
    version = data["rulesPackVersion"]
    rhash = data.get("rulesHash", "")[:12]
    vc = data["victoryConfig"]
    parents = data["parents"]
    units = data["units"]

    fr_parents = [p for p in parents if p["side"] == "french"]
    al_parents = [p for p in parents if p["side"] == "allied"]
    cohesion_rows = []
    for i in range(max(len(fr_parents), len(al_parents))):
        fp = fr_parents[i] if i < len(fr_parents) else None
        ap = al_parents[i] if i < len(al_parents) else None
        cohesion_rows.append(
            "<tr>"
            + (
                f'<td><strong>{html.escape(fp["name"])}</strong></td>'
                f'<td class="c">{fp["startingCs"]}</td>'
                f'<td class="c"><strong>{fp["cohesionThreshold"]}</strong></td>'
                f'<td class="c">{fp["tier"].capitalize()} (+{fp["demoralizeVp"]}/+{fp["shatterVp"]})</td>'
                if fp
                else "<td colspan='4'></td>"
            )
            + (
                f'<td><strong>{html.escape(ap["name"])}</strong></td>'
                f'<td class="c">{ap["startingCs"]}</td>'
                f'<td class="c"><strong>{ap["cohesionThreshold"]}</strong></td>'
                f'<td class="c">{ap["tier"].capitalize()} (+{ap["demoralizeVp"]}/+{ap["shatterVp"]})</td>'
                if ap
                else "<td colspan='4'></td>"
            )
            + "</tr>"
        )
    cohesion_html = "\n".join(cohesion_rows)

    fr_oob_html = build_oob_table(units, parents, "french")
    al_oob_html = build_oob_table(units, parents, "allied")

    setup_b64 = base64.b64encode(setup_svg_text.encode("utf-8")).decode("ascii")

    crt_cols = ["1-5", "1-4", "1-3", "1-2", "1-1", "2-1", "3-1", "4-1", "5-1", "6-1"]
    crt_rows = [
        ["Ae", "Ar", "Dr", "Dr", "De", "De", "De", "De", "De", "De"],
        ["Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De", "De"],
        ["Ae", "Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De"],
        ["Ae", "Ae", "Ae", "Ar", "Dr", "Dr", "Dr", "De", "De", "De"],
        ["Ae", "Ae", "Ae", "Ae", "Ar", "Ar", "Ee", "Ee", "Ee", "De"],
        ["Ae", "Ae", "Ae", "Ae", "Ar", "Ar", "Ee", "Ee", "Ee", "De"],
    ]
    crt_body = []
    for d_idx, row in enumerate(crt_rows, start=1):
        cells = "".join(f'<td class="c crt-{c.lower()}"><strong>{c}</strong></td>' for c in row)
        crt_body.append(f'<tr><td class="c die-col"><strong>{d_idx}</strong></td>{cells}</tr>')
    crt_html = "\n".join(crt_body)

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>The Battle of Austerlitz (2 December 1805) — Rules &amp; Setup Booklet ({version})</title>
<style>
  @page {{
    size: letter portrait;
    margin: 0.36in 0.44in 0.38in 0.44in;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    font-family: "Georgia", "Liberation Serif", "DejaVu Serif", serif;
    color: #1c1917;
    font-size: 8.3pt;
    line-height: 1.25;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}
  h1, h2, h3, .sans {{
    font-family: "Liberation Sans", "DejaVu Sans", "Helvetica Neue", Arial, sans-serif;
  }}
  .page-break {{ page-break-before: always; break-before: page; }}
  .banner {{
    border-top: 3.5px solid #1e3a5f;
    border-bottom: 2px solid #9a3412;
    padding: 10px 14px 10px 14px;
    background: linear-gradient(135deg, #f8f5ee 0%, #f1ece1 100%);
    margin-bottom: 11px;
  }}
  .banner-kicker {{
    font-family: "Liberation Sans", Arial, sans-serif;
    font-size: 7.6pt;
    font-weight: 700;
    letter-spacing: 1.6px;
    text-transform: uppercase;
    color: #9a3412;
    margin-bottom: 3px;
  }}
  .banner h1 {{
    margin: 0;
    font-size: 17.5pt;
    letter-spacing: 0.4px;
    color: #1e3a5f;
  }}
  .banner-sub {{
    margin-top: 4px;
    font-size: 8.6pt;
    color: #44403c;
  }}
  .meta-strip {{
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 6px;
    font-family: "Liberation Sans", Arial, sans-serif;
    font-size: 7.8pt;
  }}
  .pill {{
    background: #fff;
    border: 1px solid #d6d3d1;
    border-radius: 3px;
    padding: 2px 7px;
    color: #292524;
  }}
  h2 {{
    font-size: 9.8pt;
    color: #1e3a5f;
    border-bottom: 1.4px solid #cbd5e1;
    padding-bottom: 1.5px;
    margin: 7px 0 4px 0;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }}
  h3 {{
    font-size: 8.6pt;
    color: #7c2d12;
    margin: 5px 0 2px 0;
  }}
  p {{ margin: 0 0 4px 0; }}
  ul, ol {{ margin: 2px 0 4px 0; padding-left: 16px; }}
  li {{ margin-bottom: 1.8px; }}
  code {{
    font-family: "DejaVu Sans Mono", "Liberation Mono", monospace;
    font-size: 7.7pt;
    background: #f5f5f4;
    padding: 0.5px 3px;
    border-radius: 2px;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin: 3px 0 5px 0;
    font-size: 7.6pt;
  }}
  th, td {{
    border: 1px solid #d6d3d1;
    padding: 2.2px 4.5px;
    vertical-align: top;
  }}
  th {{
    background: #1e3a5f;
    color: #ffffff;
    font-family: "Liberation Sans", Arial, sans-serif;
    font-weight: 700;
    font-size: 7.7pt;
    letter-spacing: 0.3px;
  }}
  tr:nth-child(even) td {{ background: #fafaf9; }}
  td.c, th.c {{ text-align: center; }}
  td.r, th.r {{ text-align: right; }}
  .two-col {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    align-items: start;
  }}
  .callout {{
    background: #fefce8;
    border-left: 3.5px solid #ca8a04;
    padding: 5px 8px;
    margin: 6px 0;
    font-size: 8.5pt;
  }}
  .callout-blue {{
    background: #eff6ff;
    border-left: 3.5px solid #2563eb;
    padding: 5px 8px;
    margin: 6px 0;
    font-size: 8.5pt;
  }}
  .die-col {{ background: #e7e5e4 !important; width: 32px; }}
  .crt-de {{ background: #dcfce7 !important; color: #166534; }}
  .crt-dr {{ background: #ecfccb !important; color: #3f6212; }}
  .crt-ee {{ background: #fef3c7 !important; color: #92400e; }}
  .crt-ar {{ background: #ffedd5 !important; color: #9a3412; }}
  .crt-ae {{ background: #fee2e2 !important; color: #991b1b; }}
  .oob-table {{ font-size: 6.7pt; line-height: 1.12; }}
  .oob-table th {{ font-size: 6.6pt; padding: 1.8px 3px; }}
  .oob-table td {{ padding: 1.2px 3px; }}
  .oob-table tr.parent-row td {{
    background: #e2e8f0 !important;
    color: #0f172a;
    padding: 1.8px 4px;
    font-family: "Liberation Sans", Arial, sans-serif;
    font-size: 6.6pt;
  }}
  .oob-allied tr.parent-row td {{ background: #fee2e2 !important; color: #450a0a; }}
  .parent-meta {{ font-weight: 400; color: #475569; }}
  .setup-frame {{
    border: 1.5px solid #78716c;
    background: #ffffff;
    padding: 5px;
    text-align: center;
  }}
  .setup-frame img {{
    width: 100%;
    max-height: 7.1in;
    object-fit: contain;
    display: block;
    margin: 0 auto;
  }}
  .footer {{
    margin-top: 8px;
    padding-top: 4px;
    border-top: 1px solid #d6d3d1;
    display: flex;
    justify-content: space-between;
    font-family: "Liberation Sans", Arial, sans-serif;
    font-size: 7.2pt;
    color: #57534e;
  }}
  .clock-strip {{
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 3px;
    margin: 5px 0 7px 0;
  }}
  .clock-cell {{
    border: 1px solid #a8a29e;
    background: #f5f5f4;
    text-align: center;
    padding: 3px 2px;
    font-family: "Liberation Sans", Arial, sans-serif;
    font-size: 7.2pt;
  }}
  .clock-cell strong {{ display: block; font-size: 7.8pt; color: #1e3a5f; }}
  .clock-reinf {{ background: #dbeafe; border-color: #3b82f6; }}
  .clock-end {{ background: #fee2e2; border-color: #dc2626; }}
</style>
</head>
<body>

<!-- ==================== PAGE 1 ==================== -->
<div class="banner">
  <div class="banner-kicker">Napoleonic Operational Hex-and-Counter Series · Print-and-Play Rules &amp; Setup Booklet</div>
  <h1>THE BATTLE OF AUSTERLITZ (2 DECEMBER 1805)</h1>
  <div class="banner-sub">Complete Rules of Play, 1979 SPI Combat Results Table, Formation Cohesion Reference, Order of Battle &amp; 07:00 Setup Map</div>
  <div class="meta-strip">
    <span class="pill"><strong>Rules Pack:</strong> {html.escape(version)} ({html.escape(rhash)})</span>
    <span class="pill"><strong>Scale:</strong> 400 m/hex · 31×34 Grid (1,054 Hexes)</span>
    <span class="pill"><strong>Duration:</strong> 10 Hourly Turns (07:00–16:00)</span>
    <span class="pill"><strong>Counters:</strong> 63 Units (28 French / 35 Allied)</span>
    <span class="pill"><strong>Companion Kit:</strong> map-print-arch-c.pdf · counters-letter.pdf</span>
  </div>
</div>

<h2>1. Scale Basis &amp; Historical Design</h2>
<p><em>The Battle of Austerlitz</em> adapts the classic 1979 SPI <em>Napoleon at Waterloo</em> operational system (one unit per hex, no stacking, mandatory ZOC combat, 1979 CRT) to an <strong>isotropic 400 m/hex</strong> battlefield covering 11.2 × 13.5 km from Santon and the Brünn road south to Telnitz and the Satschan Pond.</p>
<ul>
  <li><strong>No Stacking &amp; Frontages:</strong> A deployed French division (6,000–8,000 men) or Coalition brigade (4,000–5,500 men) matches a 400 m hex cleanly; corps artillery parks fire from 1–3 hexes behind the line rather than stacking.</li>
  <li><strong>Hourly March Rates:</strong> Infantry <code>MA 4</code> (~1.6 km/hr off-road), Cavalry <code>MA 5</code>, Guard Light Cavalry <code>MA 6</code>, Artillery <code>MA 3</code>. Roads negate uphill +1 MP costs so Soult can climb onto Pratzen in ~2 hours.</li>
  <li><strong>Artillery Ranges:</strong> Range 2 (~800 m) from Low/Shoulder ground; Range 3 (~1,200 m) from commanding Crest hexes (Santon, Pratzen Heights); plus Range 1 point-blank fire across impassable stream hexsides.</li>
</ul>

<h2>2. Sequence of Play &amp; Turn Clock</h2>
<p>The battle lasts <strong>10 Game Turns</strong> (Turn 1 = <code>07:00</code> through Turn 10 = <code>16:00</code>). Each turn executes six steps in strict order:</p>
<div class="two-col">
  <ol>
    <li><strong>French LoC / Isolation Check:</strong> Check Line of Communication for every on-map French parent; apply +2 isolation strain if cut off.</li>
    <li><strong>French Movement Phase:</strong> Move French units and enter eligible reinforcements.</li>
    <li><strong>French Combat Phase:</strong> Resolve mandatory ZOC attacks and optional attacks/bombardments.</li>
  </ol>
  <ol start="4">
    <li><strong>Allied LoC / Isolation Check:</strong> Check Line of Communication for every on-map Allied parent; apply +2 isolation strain if cut off.</li>
    <li><strong>Allied Movement Phase:</strong> Move Allied units.</li>
    <li><strong>Allied Combat Phase:</strong> Resolve mandatory ZOC attacks and optional attacks/bombardments.</li>
  </ol>
</div>
<div class="clock-strip">
  <div class="clock-cell"><strong>T1 · 07:00</strong>Fog Hold</div>
  <div class="clock-cell clock-reinf"><strong>T2 · 08:00</strong>Friant @0127</div>
  <div class="clock-cell clock-reinf"><strong>T3 · 09:00</strong>I Corps @0108</div>
  <div class="clock-cell"><strong>T4 · 10:00</strong>Pratzen</div>
  <div class="clock-cell"><strong>T5 · 11:00</strong>Mid-Morn</div>
  <div class="clock-cell"><strong>T6 · 12:00</strong>Noon</div>
  <div class="clock-cell"><strong>T7 · 13:00</strong>Afternoon</div>
  <div class="clock-cell"><strong>T8 · 14:00</strong>Counter</div>
  <div class="clock-cell"><strong>T9 · 15:00</strong>Dusk Near</div>
  <div class="clock-cell clock-end"><strong>T10 · 16:00</strong>Final VP</div>
</div>

<h2>3. Units, Stacking &amp; Reinforcements</h2>
<ul>
  <li><strong>63 Combat Units:</strong> 28 French (98 CS: 22 on-map at 07:00 = 78 CS; 6 reinforcements = 20 CS) and 35 Allied (110 CS, all on-map at 07:00). Legrand's 7 CS division begins split between its two historical garrisons: <em>Legrand</em> (4-4) at west-bank Sokolnitz <code>0724</code> and <em>3e/Tir.</em> (3-4) at east-bank Telnitz <code>0627</code> (sharing the <code>fr_hold</code> parent).</li>
  <li><strong>No Stacking:</strong> Friendly units may move <em>through</em> friendly-occupied hexes, but every hex may hold <strong>at most one unit</strong> at the end of movement and after every retreat or advance. Units may never enter enemy-occupied hexes or exit the map (a retreat forced off-map eliminates the unit).</li>
  <li><strong>French Reinforcements:</strong>
    <ul>
      <li><strong>Turn 2 (08:00), hex <code>0127</code></strong> (Raygern–Telnitz road): <em>Friant</em> (3-4), <em>Bourcier</em> (1-5), <em>III Arty</em> (2-3).</li>
      <li><strong>Turn 3 (09:00), hex <code>0108</code></strong> (Brünn–Schlapanitz road): <em>Rivaud</em> (6-4), <em>Drouet</em> (5-4), <em>I Arty</em> (3-3).</li>
    </ul>
    Entry costs <strong>1 MP</strong>; remaining MP may be spent immediately. Multiple units may enter one by one in the same phase, provided the entry hex is unoccupied and not in an enemy ZOC. Entry may be delayed to a later French Movement Phase.
  </li>
</ul>

<div class="callout">
  <strong>Morning Fog Hold (Optional Realism Rule — Enabled by Default):</strong> At 07:00, Soult's IV Corps assault echelon lay concealed in the Goldbach valley mist awaiting Napoleon's order. When enabled, <strong>St-Hilaire</strong>, <strong>Vandamme</strong>, and <strong>IV Arty</strong> cannot move on Turn 1 (07:00) and release automatically on Turn 2 (08:00).
</div>

<div class="footer">
  <span>The Battle of Austerlitz · Canonical Rules Pack {html.escape(version)}</span>
  <span>Page 1 of 5</span>
</div>

<!-- ==================== PAGE 2 ==================== -->
<div class="page-break"></div>
<h2>4. Terrain, Streams, Elevation &amp; Movement</h2>
<table>
  <thead>
    <tr>
      <th style="width:28%">Terrain / Hexside</th>
      <th class="c" style="width:18%">MP Cost</th>
      <th>Movement, ZOC, Combat &amp; LOS Effects</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Clear, Road, Building, Walled, Fortified</td><td class="c"><strong>1 MP</strong></td><td>Normal entry. Building, Walled (Pheasantry <code>0821</code>), Woods-Road, and Fortified (Santon <code>1503</code>) <strong>double (×2)</strong> defender printed CS.</td></tr>
    <tr><td><strong>Uphill Step</strong> (Low→Shoulder / Shoulder→Crest)</td><td class="c"><strong>+1 MP</strong> (2 MP)</td><td><strong>Negated along a connected Road hexside</strong> (costs 1 MP). Level or downhill steps always cost 1 MP.</td></tr>
    <tr><td>Woods-Road (<code>woods-road</code>)</td><td class="c"><strong>1 MP</strong></td><td>Enter and exit <strong>only across a connected road hexside</strong> (including retreat &amp; advance). Doubles defense (×2); blocks artillery LOS.</td></tr>
    <tr><td>Closed Woods, Pond (Satschan / Menitz)</td><td class="c"><strong>Impassable</strong></td><td>Never entered by any unit. Blocks artillery bombardment LOS if intermediate between gun and target.</td></tr>
    <tr><td>Impassable Stream Hexside (Goldbach / Litava)</td><td class="c"><strong>Impassable</strong></td><td>Blocks movement, retreat, advance, <strong>ZOC, and melee contact</strong>. Artillery may bombard across stream hexsides (even at Range 1). Litava has no crossings.</td></tr>
    <tr><td><strong>Bridge</strong> (white circle on map)</td><td class="c"><strong>1 MP</strong> (all arms)</td><td>Full crossing for movement, retreat, advance, ZOC, melee, and LoC: Girzikowitz (<code>1209–1309</code>), Puntowitz (<code>1113–1213</code>), Sokolnitz (<code>0723–0823</code>), Telnitz (<code>0527–0627</code>).</td></tr>
    <tr><td><strong>Ford / Causeway</strong> (amber <code>F</code> on map)</td><td class="c"><strong>2 MP</strong> (Inf/Cav)<br/><em>No Artillery</em></td><td>Kobelnitz pond-dike (<code>0917–1017</code>). Infantry &amp; cavalry may move, retreat, advance, and exert ZOC (2 MP); <strong>impassable to artillery</strong> (no movement, retreat, advance, or ZOC across ford). Transmits LoC.</td></tr>
  </tbody>
</table>

<h3>4.1 Zones of Control (ZOC)</h3>
<ul>
  <li>Every unit exerts a ZOC into all adjacent passable hexes (not ponds or woods) <strong>except across impassable stream hexsides</strong> — and <strong>artillery does not exert ZOC across a ford</strong> (bridges transmit ZOC for all arms; fords transmit ZOC for infantry and cavalry only).</li>
  <li>Entering an enemy ZOC <strong>immediately ends</strong> a unit's movement for that phase. A unit starting its Movement Phase in an enemy ZOC <strong>cannot move</strong> during the Movement Phase (it may only leave via combat retreat or advance).</li>
</ul>

<h2>5. Combat, Elevation Shifts &amp; Artillery Bombardment</h2>
<ul>
  <li><strong>Mandatory ZOC Combat:</strong> At the start of the Combat Phase, every phasing unit in contact with an enemy must attack, and every enemy unit in contact with a phasing unit must be attacked. Units separated by an impassable stream hexside are <em>not</em> in contact and cannot melee. Each unit attacks at most once; each defender is attacked at most once. Multi-defender attacks require every adjacent attacker to be in contact with every defender.</li>
  <li><strong>Defense Multipliers:</strong> Defenders in <strong>Building, Woods-Road, Walled, or Fortified</strong> hexes double (<strong>×2</strong>) their printed CS. Elevation does <em>not</em> multiply defense (preventing ×4 super-stacking); instead it grants a column shift below.</li>
  <li><strong>Artillery Bombardment:</strong> Friendly artillery <em>not in an enemy ZOC</em> may bombard alone (single target hex) or support adjacent melee attackers.
    <ul>
      <li><strong>Range:</strong> 2 hexes from Low/Shoulder; <strong>2 or 3 hexes from Crest</strong>; or <strong>Range 1 directly across an impassable stream hexside</strong>.</li>
      <li><strong>Line of Sight:</strong> Blocked only if an intermediate shortest-path hex is <code>woods</code>, <code>woods-road</code>, or <code>pond</code>. Units, buildings, streams, and elevation do not block LOS.</li>
      <li>Bombarding artillery is immune to <code>Ae</code>, <code>Ar</code>, and <code>Ee</code> losses, cannot advance, and may voluntarily retreat 1 hex after <code>Ae</code>, <code>Ar</code>, or <code>Ee</code>.</li>
    </ul>
  </li>
  <li><strong>Odds &amp; Cumulative Column Shifts (clamped to <code>1-5</code> … <code>6-1</code>):</strong> Divide total Attack CS by Defense Strength (round down in defender's favor). Attacker may declare a <strong>voluntary odds reduction</strong> (e.g., <code>3-1 → 2-1</code> to avoid Exchange risk) before shifts &amp; die roll. Then apply:
    <ul>
      <li><strong>Defending Uphill (−1 col):</strong> If <em>every</em> adjacent melee attacker is strictly lower than <em>every</em> defender (<code>Low &lt; Shoulder &lt; Crest</code>). Pure bombardment ignores uphill shift.</li>
      <li><strong>Demoralized Attacker (−1 col):</strong> If ≥50% of attacking force's printed CS belongs to demoralized parent(s).</li>
      <li><strong>Demoralized Defender (+1 col):</strong> If ≥50% of defending force's printed CS belongs to demoralized parent(s).</li>
    </ul>
  </li>
</ul>

<h3>5.1 Combat Results Table (1979 SPI Napoleon at Waterloo CRT)</h3>
<table>
  <thead>
    <tr>
      <th class="c">d6</th>
      {''.join(f'<th class="c">{c}</th>' for c in crt_cols)}
    </tr>
  </thead>
  <tbody>
    {crt_html}
  </tbody>
</table>
<p style="font-size:8.0pt;color:#44403c;">
  <strong>Ae</strong> = Adjacent attackers eliminated (defenders may advance 1 hex) ·
  <strong>Ar</strong> = Adjacent attackers retreat 1 hex (+strain; defenders may advance) ·
  <strong>Ee</strong> = Defenders eliminated; attacker eliminates adjacent attacker(s) totaling ≥ defender <em>printed</em> CS (survivors may advance) ·
  <strong>Dr</strong> = Defenders retreat 1 hex (+strain; attackers may advance) ·
  <strong>De</strong> = Defenders eliminated (attackers may advance 1 hex).
  <strong>Retreat:</strong> Must enter a passable hex free of enemies and enemy ZOCs (preferring non-adjacent to attackers); may displace a friendly unit chain if no empty hex exists, else eliminated. <strong>Demoralized units may never advance after combat.</strong>
</p>

<div class="footer">
  <span>The Battle of Austerlitz · Canonical Rules Pack {html.escape(version)}</span>
  <span>Page 2 of 5</span>
</div>

<!-- ==================== PAGE 3 ==================== -->
<div class="page-break"></div>
<h2>6. Formation Cohesion (Echelon-Level Demoralization)</h2>
<p>There is <strong>no army-wide demoralization</strong>. Instead, track <strong>Formation Strain</strong> independently for all <strong>16 Parent Formations</strong>. French <em>Grande Armée</em> parents break at <code>ceil(0.60 × CS)</code>; Coalition parents break at <code>ceil(0.50 × CS)</code>.</p>

<table>
  <thead>
    <tr>
      <th>French Parent Formation</th><th class="c">CS</th><th class="c">Thresh</th><th class="c">Tier (Dem/Shat)</th>
      <th>Allied Parent Formation</th><th class="c">CS</th><th class="c">Thresh</th><th class="c">Tier (Dem/Shat)</th>
    </tr>
  </thead>
  <tbody>
    {cohesion_html}
  </tbody>
</table>

<div class="two-col">
  <div>
    <h3>Strain Accumulation</h3>
    <ul>
      <li><strong>Unit Eliminated:</strong> <code>+printed CS</code> strain to its parent.</li>
      <li><strong>Combat Retreat (<code>Ar</code>/<code>Dr</code>):</strong> <code>+1</code> strain (CS 1–5) or <code>+2</code> strain (CS ≥ 6).</li>
      <li><strong>Isolation (Start of Friendly Turn):</strong> <code>+2</code> strain if <em>no</em> surviving on-map unit of that parent can trace a valid Line of Communication (LoC) to a friendly map edge.</li>
    </ul>
  </div>
  <div>
    <h3>Demoralization, Shatter &amp; LoC Tracing</h3>
    <ul>
      <li><strong>Demoralized:</strong> Permanent once <code>strain ≥ Threshold</code> <em>and</em> at least one maneuver (non-artillery) unit suffered loss/strain. Demoralized units suffer −1/+1 combat shifts and <strong>cannot advance or capture objectives</strong>.</li>
      <li><strong>Shattered:</strong> Once <code>eliminatedCs ≥ ceil(0.75 × startingCs)</code> or all maneuver units are eliminated/pocketed.</li>
      <li><strong>LoC Edges:</strong> French = <strong>West edge</strong> (col <code>01</code>); Allied = <strong>North</strong> (row <code>01</code>) or <strong>East</strong> (col <code>31</code>). Path uses passable edges free of enemies and unoccupied enemy ZOCs. <strong>Friendly-occupied road hexes negate enemy ZOC for LoC.</strong></li>
    </ul>
  </div>
</div>

<h2>7. Campaign Victory Conditions (Evaluated at 16:00)</h2>
<p>Victory is determined by <strong><code>Net VP = French VP − Allied VP</code></strong> after Allied Combat on Turn 10 (<code>16:00</code>), reflecting both battlefield attrition and the December 1805 strategic campaign stakes.</p>

<table>
  <thead>
    <tr>
      <th style="width:27%">Victory Category</th>
      <th style="width:36.5%">French Victory Points</th>
      <th style="width:36.5%">Allied Victory Points</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><strong>Eliminated Enemy CS</strong></td><td><code>+1 VP</code> per eliminated Allied CS</td><td><code>+1 VP</code> per eliminated French CS</td></tr>
    <tr><td><strong>Enemy Parent Demoralized</strong></td><td><code>+4</code> (Minor) / <code>+6</code> (Major) / <code>+10</code> (Guard)</td><td><code>+4</code> (Minor) / <code>+6</code> (Major) / <code>+10</code> (Reserve)</td></tr>
    <tr><td><strong>Enemy Parent Shattered</strong></td><td><code>+4 VP</code> bonus per shattered Allied parent</td><td><code>+4 VP</code> bonus per shattered French parent</td></tr>
    <tr><td><strong>Pratzen Heights</strong> (<code>1617</code> &amp; <code>1520</code>)</td><td><strong><code>+{vc['pratzenBothFrenchVp']} VP</code></strong> (both) or <strong><code>+{vc['pratzenOneFrenchVp']} VP</code></strong> (one)</td><td><code>+{vc['pratzenBothAlliedVp']} VP</code> (if Allies hold both)</td></tr>
    <tr><td><strong>Brünn–Vienna Line</strong> (deep west bank cols <code>01–04</code>, south of Schlapanitz)</td><td>—</td><td><code>+1 VP</code> per supplied, undemoralized Allied infantry CS (<strong>cap <code>+{vc['westBankInfCsCapVp']} VP</code></strong>)</td></tr>
    <tr><td><strong>Brünn Road Severed</strong> (<code>0808</code> or <code>1005</code>)</td><td>—</td><td><strong><code>+{vc['schlapanitzOrZuranAlliedVp']} VP</code></strong> if undemoralized Allied unit occupies Schlapanitz or Zuran</td></tr>
    <tr><td><strong>Northern Anchor</strong></td><td><code>+{vc['blasowitzAndHolubitzFrenchVp']} VP</code> if French control <em>both</em> Blasowitz (<code>2009</code>) &amp; Holubitz (<code>2606</code>)</td><td><code>+{vc['santonAlliedVp']} VP</code> if Allies control Santon (<code>1503</code>)</td></tr>
    <tr><td><strong>Southern Pocket (16:00 LoC)</strong></td><td><strong><code>+{vc['pocketCsMultiplier']} VP</code></strong> per Allied CS without LoC at 16:00 (rounded down; also counts toward parent shatter!)</td><td>—</td></tr>
    <tr><td><strong>Allied Operational Isolation</strong></td><td><strong><code>+{vc['alliedIsolationParentVp']} VP</code></strong> per Allied parent isolated at start of Allied turn (<strong>cap <code>+{vc['alliedIsolationCapVp']} VP</code></strong>)</td><td>—</td></tr>
  </tbody>
</table>

<div class="callout-blue">
  <strong>Campaign Outcome Tiers (Napoleon's Burden of Proof):</strong>
  <ul style="margin-top:3px;margin-bottom:0;">
    <li><strong>French Decisive Victory (Peace of Pressburg):</strong> <code>Net VP ≥ +{vc['frenchDecisiveNetVp']}</code> <strong>AND</strong> French Reserve (<code>fr_reserve</code>) is not Shattered <strong>AND</strong> Allies do not hold Schlapanitz/Zuran.</li>
    <li><strong>French Tactical Victory:</strong> <code>Net VP +{vc['frenchTacticalNetVp']} to +{vc['frenchDecisiveNetVp']-1}</code> (or <code>≥ +{vc['frenchDecisiveNetVp']}</code> with Reserve shattered or Brünn road severed).</li>
    <li><strong>Draw / Contested Campaign:</strong> <code>Net VP +{vc['drawMinNetVp']} to +{vc['frenchTacticalNetVp']-1}</code>.</li>
    <li><strong>Allied Strategic Victory:</strong> <code>Net VP ≤ {vc['drawMinNetVp']-1}</code> (Allies hold the field, bleed Napoleon, or sever his Vienna supply line).</li>
  </ul>
</div>

<p style="font-size:8.0pt;color:#44403c;margin-top:4px;">
  <strong>Objective Control:</strong> Control belongs to the side currently occupying an objective hex, or the last side to occupy it with an undemoralized unit. At 07:00, Allies control Pratzen Village (<code>1617</code>), Pratzen Summit (<code>1520</code>), Blasowitz (<code>2009</code>), and Holubitz (<code>2606</code>); French control Santon (<code>1503</code>), Schlapanitz (<code>0808</code>), and Zuran (<code>1005</code>).
</p>

<div class="footer">
  <span>The Battle of Austerlitz · Canonical Rules Pack {html.escape(version)}</span>
  <span>Page 3 of 5</span>
</div>

<!-- ==================== PAGE 4 ==================== -->
<div class="page-break"></div>
<h2>8. Order of Battle &amp; Historical 07:00 Setup Roster</h2>
<div class="two-col">
  <div>
    <h3 style="color:#1e3a5f;margin-top:2px;">French Grande Armée (28 Units · 98 CS)</h3>
    <table class="oob-table">
      <thead>
        <tr><th>Unit</th><th class="c">Ech</th><th class="c">Arm</th><th class="c">CS-MA</th><th class="c">Setup / Entry</th></tr>
      </thead>
      <tbody>
        {fr_oob_html}
      </tbody>
    </table>
  </div>
  <div>
    <h3 style="color:#991b1b;margin-top:2px;">Russo-Austrian Coalition (35 Units · 110 CS)</h3>
    <table class="oob-table oob-allied">
      <thead>
        <tr><th>Unit</th><th class="c">Ech</th><th class="c">Arm</th><th class="c">CS-MA</th><th class="c">Setup Hex</th></tr>
      </thead>
      <tbody>
        {al_oob_html}
      </tbody>
    </table>
  </div>
</div>

<div class="footer">
  <span>The Battle of Austerlitz · Canonical Rules Pack {html.escape(version)}</span>
  <span>Page 4 of 5</span>
</div>

<!-- ==================== PAGE 5 ==================== -->
<div class="page-break"></div>
<h2>9. Historical 07:00 Deployment Map &amp; Print-and-Play Assembly Guide</h2>
<div class="setup-frame">
  <img src="data:image/svg+xml;base64,{setup_b64}" alt="Austerlitz 07:00 Historical Setup Map" />
</div>

<div class="two-col" style="margin-top:8px;">
  <div class="callout-blue" style="margin:0;">
    <strong>Print-and-Play Assembly Checklist:</strong>
    <ul style="margin-top:2px;margin-bottom:0;font-size:8.0pt;">
      <li><strong>Map:</strong> Print <code>map-print-arch-c.pdf</code> at 100% scale on Arch C (18×24 in) at a print shop, or tile-print at 100% across 6 U.S. Letter sheets.</li>
      <li><strong>Counters:</strong> Print <code>counters-letter.pdf</code> at 100% ("Actual Size" — verify 100 mm / 4 in bar), spray-mount onto chipboard/cardstock, and trim along outer crop marks.</li>
      <li><strong>Markers:</strong> Use the 24 included Turn, Demoralized, Shattered, Isolated, and Control markers to track Formation Cohesion on Page 3.</li>
    </ul>
  </div>
  <div class="callout" style="margin:0;">
    <strong>Quick-Reference Combat &amp; Cohesion Summary:</strong>
    <ul style="margin-top:2px;margin-bottom:0;font-size:8.0pt;">
      <li><strong>×2 Defense:</strong> Building, Walled, Woods-Road, Fortified (never ×4 with height).</li>
      <li><strong>Shifts:</strong> Uphill melee <code>−1</code> · Demor Att <code>−1</code> · Demor Def <code>+1</code> · Voluntary reduction allowed before shifts.</li>
      <li><strong>Strain:</strong> Elim <code>+CS</code> · Retreat <code>+1</code> (CS 1–5) / <code>+2</code> (CS 6+) · Isolated <code>+2</code>/turn.</li>
      <li><strong>Bridges:</strong> <code>1209–1309</code>, <code>1113–1213</code>, <code>0723–0823</code>, <code>0527–0627</code> (1 MP). <strong>Ford:</strong> <code>0917–1017</code> (2 MP, no arty).</li>
    </ul>
  </div>
</div>

<div class="footer">
  <span>The Battle of Austerlitz · Canonical Rules Pack {html.escape(version)} ({html.escape(rhash)})</span>
  <span>Page 5 of 5</span>
</div>

</body>
</html>
"""


def find_chrome() -> str:
    for cand in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(cand)
        if found:
            return found
    raise RuntimeError("No headless Chrome/Chromium binary found for PDF rendering")


def main() -> None:
    data = json.loads(DATA_JSON.read_text(encoding="utf-8"))
    setup_svg_text = SETUP_SVG.read_text(encoding="utf-8")
    doc_html = build_html(data, setup_svg_text)

    chrome = find_chrome()
    with tempfile.TemporaryDirectory() as tmpdir:
        html_path = Path(tmpdir) / "rules-booklet.html"
        html_path.write_text(doc_html, encoding="utf-8")
        OUT_PDF.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            f"--print-to-pdf={OUT_PDF}",
            html_path.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode != 0 or not OUT_PDF.exists():
            raise RuntimeError(f"Chrome PDF export failed (rc={res.returncode}): {res.stderr}")

    size_kb = OUT_PDF.stat().st_size / 1024.0
    print(f"Generated {OUT_PDF.relative_to(REPO_ROOT)} ({size_kb:.1f} KB) for {data['rulesPackVersion']}")


if __name__ == "__main__":
    main()
