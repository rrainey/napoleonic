# Map principles

Rules for every scenario sheet. Hex scale stays about 260 m, with one full-strength division or equivalent brigade on one hex. These rules decide what is allowed onto that grid.

A book map redrawn for a modern history is not a source. It is a picture of a source. Use the thing it was drawn from.

## 1. Battle maps first, then period military surveys

Authority runs in this order. A lower tier never overwrites a higher one.

1. **Contemporary battle plans** drawn by someone who was there, or by the engineer service for the battle, at a scale fine enough to place a village and a bridge. About 1:25,000 or finer. Troop arrows on these sheets are evidence for the fighting. The ground they are drawn on is evidence for the map.
2. **State military topographic surveys** nearest the date of the battle. These are the published military reference maps of the period. The Habsburg series is the one that covers this project's central-European battlefields, at 1:28,800:
   - First Military Survey (Josephinische Landesaufnahme). Moravia was surveyed in 1764–1768 and rectified in 1780–1783. It was drawn for cover, roads, and water. A georeferenced copy of this series is only good to about 200 m, which is one hex, so it is an authority for what existed and not a coordinate to snap a hex corner to.
   - Second Military Survey (Franziszeische Landesaufnahme). Moravia and Austrian Silesia were surveyed in 1836–1842. It is triangulated and is the right geometric control. It is a generation after Austerlitz and a generation before the later battles.
3. **Other surveyed maps of the period**, when the military sheet generalizes a village. In the Habsburg lands the stable cadastre, at 1:2,880, is the building-and-lane survey. It is fiscal, not military. It outranks a modern image for a house or a lane, and it loses to a battle plan or a military survey for water, woods, and relief.
4. **A battle account**, only for a feature the maps omit: a ford a named formation used, a wall, a scarped mound. Mark that feature as estimated.
5. **Modern elevation and imagery**, last, and only for the jobs in sections 4 and 5.

Where two sources of the same tier disagree, take the date closer to the battle and record the disagreement.

Scale is part of authority. A theater map at 1:200,000, and a situation plate whose bar is several kilometers, can confirm that a road existed. They cannot place a bridge.

## 2. Buildings, towns, and roads come from historical maps

Town extent, the castle, the chapel, the mill, and the road net are taken from tier 1 or tier 2. A road that exists now and is absent from those maps is not on the sheet. A road those maps show, and that is gone now, stays.

At 260 m a village is usually one hex, or two when the historical map shows two distinct strongpoints (a village and a castle, a church and a château). The cadastre is how to settle a two-hex village. It is not an invitation to draw every house.

## 3. Streams and rivers lie on hex edges

Water that formed troops could not cross is a hex-side. The historical source supplies the course and every bridge and ford. The grid is then rotated and shifted so that course falls on hex edges. Hex size stays 260 m. Orientation is free.

The course on the sheet is one chain of hex sides. Consecutive sides share a vertex. A side is chosen to run with the local direction of the bed. On a north-south bed the diagonal sides are the usual choice. A horizontal side is the exception, used where the bed turns toward east-west or where the bed steps across into the next column. A bridge or a ford is a passable side of that chain. The chain stops where the bed enters a pond or a causeway between ponds.

A crossing exists only where the historical map marks a bridge or a ford that formed troops and guns could use, or where an account says a named formation crossed. A footbridge, a mill plank, and a modern culvert do not qualify. No ford is added to make a scenario work.

A meander that will not sit on hex edges is generalized to the valley line, and the generalization is written on the scenario map notes.

A pond or lake large enough to block a retreat is impassable ground, taken from the shoreline on the battle plan or the survey from before any later drainage. The Satschan pond at Austerlitz was drained in 1834. The Moravian Second Survey began in 1836, so that survey is the wrong shoreline for that pond.

Units do not cross a water hex-side except at a designated bridge or ford. Combat across any other water hex-side is forbidden. This is the Ligny brook rule, applied to every scenario.

## 4. Modern elevation augments relief only

A digital elevation model classifies valley, slope, and crest for a high-ground rule. It does not move a village, a road, or a shore.

The Santon, the Pratzen west face, and the Zuran are the sort of ground that qualifies: a rise troops treated as a position. A few meters of noise does not. For this battlefield the Czech DMR 5G (or another lidar set) is the elevation source. Shuttle radar at 30 m is a fallback, and it is coarse for a rise of 20–40 m.

High ground is a flag on hexes the classification and the battle plan both support. Artillery range and the defender's advantage, if the rules add them, read that flag. They do not read the raw raster.

## 5. Woods and natural cover: historical first

Military surveys marked woods because cover and movement were the point of the sheet. Woods come from the battle plan and the military surveys. Where those disagree, prefer the date closer to the battle. Where none of them shows a wood and an account names one, estimate it from the modern map and mark it estimated.

Vineyards, orchards, and a pheasantry or park stay their own kind of ground until a rule says they slow movement or block fire. The old vineyards on the Pratzen, and the Sokolnitz pheasantry, are not forests.

## Provenance

Every feature class on a scenario map names its source in the map notes. Estimates are marked as estimates. A later revision replaces a class by changing its source, not by repainting the sheet from a satellite image.

## Austerlitz source stack

First use of these rules. A first ground sheet is in [`scenario-austerlitz/`](scenario-austerlitz/). Beauvoisin is still the preferred overlay. Gallica returned HTTP 403 when that sheet was drawn, so the working sources for the village lattice, the ponds, the hachures, and the woods were the Weimar plan of 1806 and the *Materialien* plan of 1806, with the First Survey's basic view used only as a topology check. The sheet's own notes say which of those classes are still generalized. When Beauvoisin is registered, the classes it covers are redrawn from it. This table remains the authority order.

| Feature | Source |
|---|---|
| Village outline, Santon, crossings, pond shore, French view of the ground | Calmet-Beauvoisin, captain of engineers, manuscript *Plan de la bataille d'Austerlitz*, 1:11,300, about 86 × 95 cm. BnF, Cartes et plans, GE AA-585 (RES). Digital copy on Gallica: `btv1b7200118d`. |
| Woods, roads, streams, and the ponds as they existed a generation before the battle | First Military Survey, Moravia, 1764–1768, rectified 1780–1783, 1:28,800. The Slavkov sheet is Moravian sheet 91. Viewable via the Czech old-maps viewer and, georeferenced, via Arcanum. Treat the georeferencing as ±200 m. |
| Geometric control for churches, the Santon mound, and roads that survived | Second Military Survey, Moravia and Silesia, 1836–1842, 1:28,800, via Arcanum. Use it to pin the grid. Do not take the Satschan shoreline from it. |
| Building-level extent, if a village might be two hexes | Stable cadastre, 1:2,880. |
| Crest, slope, valley | Czech lidar, checked against Beauvoisin. |
| Situation plates (Jomini's atlas plate at a bar of 4 versts, later book maps) | Out of the placement chain. |

The German 1805 names and the modern Czech names are a crosswalk, not two geographies: Pratzen/Prace, Sokolnitz/Sokolnice, Telnitz/Telnice, Satschan/Žatčany, Mönitz/Měnín, Zuran/Žuráň, Austerlitz/Slavkov u Brna, the Goldbach, the Litava.
