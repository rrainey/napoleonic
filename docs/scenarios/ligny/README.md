# Ligny scenario — first-pass design package

**Status:** For review. Nothing here is final; everything is set up to iterate.

## Files

- **[`map-design.md`](map-design.md)** — Extents, playable clip, terrain, brook trace, bridges, roads, entry hexes. Rationale + open questions.
- **[`map.svg`](map.svg)** — Rendered map from `scripts/generate-ligny-map.py`. Open in any browser. Playable clip is the dashed outline; village fills tan; woods fill green; plateau fills cream; brook is blue along hex-sides; bridges are white circles (fords marked `f`).
- **[`oob-counters.md`](oob-counters.md)** — Cardboard OOB in NaW counter format (CS/MA/setup), cross-referenced to existing NaW counters that can be reused (~60% of the mix). Late-entry variants for d'Erlon and Bülow.
- **[`../oob-ligny.md`](../oob-ligny.md)** — Historical OOB reference the counter list was derived from.

## Regenerating the map

```
python3 scripts/generate-ligny-map.py
```

Edits to feature placement should be made in `scripts/generate-ligny-map.py` (single source of truth) and then re-rendered. If the scenario progresses beyond first-pass review, port the placements into a TypeScript module analogous to `naw/web/src/data/map.ts` and drop the Python script.

## Summary of design choices

- **34 × 24 hex map** at **260 m/hex** (matches NaW hex scale); playable clip **30 × 20** hexes (cols 3–32, rows 3–22).
- **Ligny brook on hex-side edges** — impassable except at 9 bridges and 1 ford (Mont-Potriaux).
- **Two-hex Ligny village** to represent the church + château strongpoints.
- **Late entry variants**: (A) d'Erlon on W edge, (B) Bülow IV Corps on NE edge, (C) Lobau VI Corps release condition — all independently toggleable.
- **~60% of counters reusable from NaW's Grouchy-variant pool**; new counters mostly for Prussian III Corps (Thielemann) and Middle Guard.
