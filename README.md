# Tatreez Studio


## Screenshots / لقطات

| | |
|---|---|
| ![Editor: Arabic tools and stitch simulation / المحرر](docs/screenshots/app-v2.7.0-ui.png) | ![Design demo / عرض تصميم](docs/screenshots/app-v2.7.0-demo.png) |
| ![Mobile layout / واجهة الهاتف](docs/screenshots/app-v2.7.0-mobile.png) | ![Editor v2.5 / المحرر](docs/screenshots/ui-v2.5.png) |


Arabic-first embroidery and sewing design software. Free, fully offline, original code by **Fateh Rezzig**, MIT licensed. (Arabic readme: [README.ar.md](README.ar.md))

## Features

- **Spiral fills:** nested rings like contour but sewn as one continuous serpentine path with no interior trims — faster on the machine, smoother look.
- **Radial fills:** rays from the shape center to the rim sewn as one serpentine path with zero interior trims — ideal for circles, flowers and sun motifs.
- **Gradient fills:** the row angle sweeps from the fill angle to the end angle across the shape — the shimmering light effect of professional embroidery, with underlay and verified coverage.
- **Echo outlines:** one button adds up to 12 parallel offset outlines around any object at your spacing — bevel joins prevent spikes at concave notches.
- **Stamp library:** star, heart, crescent, flower, polygon and drop shapes at any size, added as fill, contour fill, auto-satin, outline or cross-stitch objects — each stays a fully editable parametric object.
- **Contour fills:** besides tatami, a "contour" fill style sews nested rings following the outline inward — the professional look for petals and organic shapes, with underlay and a safe stop on concave shapes.
- **Motif runs:** the motif selector now works on run/outline objects too — draw a path and pick wave, scallop, rope… the decoration sews along the path itself with a clearly visible amplitude and exact endpoints.
- **Outline run styles:** single, backstitch (overlapping classic look), or triple bean stitch (bold outlines) — applies to the straight-run tool and lettering outlines.

- **Two-color blend fills:** any fill (with or without holes) can sew as two interleaved sparse layers in two colors — each at double spacing, offset by half — giving smooth shading with only one extra color change, with tests proving the rows never overlap.
- **PhotoStitch mode:** a photo option in the digitizing panel raises colors to 8-12, keeps fine detail (regions down to 0.5 mm² instead of 2), and orders layers light-first-dark-last the way photos sew — all fills.
- **Auto-digitizing from images:** k-means color reduction, component boundary tracing (Moore tracing + Douglas-Peucker), **hole detection inside regions** (rings, donuts) preserved in the stitches, and a suggested stitch type per region: fill, **auto-satin for thin shapes**, outline only, or skip.
- **Auto-satin columns:** converts any thin stroke (stem, crescent, thick line) into a variable-width satin column via rungs perpendicular to the shape's axis, with long-stitch splitting.
- **Manual digitizing:** running stitch, satin columns from two rails, tatami fill polygons, outlines — with **drag vertex editing**: drag any point, double-click an edge to insert a point, Delete removes one. Full **undo/redo** (Ctrl+Z / Ctrl+Y, 50 steps), **autosave** to browser storage with restore on open, object reorder/duplicate, zoom-to-fit, cursor readout, and a built-in help overlay.
- **Motif fills:** plain, wave, zigzag, scallop, diamond, chevron, or rope patterned fill rows, per object.
- **Design health panel:** stitch-length stats (min/avg/max), short-stitch, jump, trim and color-change counts, sew-time estimate at a selectable machine speed, and warnings (over-long stitches, too many short stitches, hoop overflow, too many color changes).
- **Hoop sizes:** 100×100, 130×180, 200×200, 200×300 mm; the hoop outline turns red when the design overflows it. On-canvas mm rulers.
- **Stitch-level editing:** any object can be exploded into raw stitch segments, then edited vertex by vertex with the same edit tool.
- **Batch export:** one click exports all 7 formats, each verified by re-reading.
- **Design transforms:** scale by percent, rotate by any angle, mirror horizontally/vertically, center in hoop — on any selected object (parametric objects regenerate their stitches, preserving quality), plus a one-click basting box around the whole design. Arabic-styled file pickers throughout.
- **Color-change optimizer:** one click regroups same-color objects (stable order within each color) and reports the color changes before and after.
- **Customer PNG preview:** exports a 1200×1200 render of the design on a light-fabric background, ready to send to a customer before sewing.
- **Snap-to-grid:** optional 1 mm snap while drawing.
- **Production worksheet:** a print/PDF sheet with the design preview, stats, size, hoop, time estimate, and the color sequence with stitch counts per color — hang it on the machine during the run.
- **Machine preview thumbnails:** PES/PEC exports carry real PEC graphics blocks (48×38, combined and per color), so the design preview shows on machine screens and in Brother software.
- **Touch / Android ready:** pointer-event canvas (draw with a finger), two-finger pinch zoom and pan, double-tap to finish/insert, on-screen undo/redo/finish/delete-vertex buttons, responsive layout with a slide-in settings panel on small screens, no hover-only features.
- **Cross-stitch:** turns any polygon into X cells on a grid with adjustable cell size, with clean jumps between rows.
- **Appliqué:** one object emits the full sequence: placement run, stop, tackdown run, stop, adjustable-width satin cover.
- **Arabic lettering:** any system font, **adjustable letter spacing**, bold option, and three stitch types — **per-glyph satin** (each letter becomes a variable-width satin column), fill, or outline; Arabic shaping via the browser engine.
- **SVG import** (paths sampled to runs).
- **Real stitch parameters:** density (row spacing), max stitch length, fill angle, pull compensation, underlay (edge walk + light zigzag), automatic splitting of over-long satin stitches, trim insertion on long jumps.
- **Fabric presets:** cotton, denim, terry, leather, silk — one click sets density, pull compensation, stitch length and underlay, applied to the selected object.
- **Machine thread charts:** Brother PEC (65 colors) and Janome JEF (79 colors) palettes with original names and numbers — click to adopt a color, or use "Snap all design colors to this chart" to re-map every object color to its nearest chart entry in one click (undoable).
- **Sequin mode:** a sequin tool that drops sequins along a drawn path — pick the diameter (2–9 mm) and spacing, with thread tacking (cross or star) over each sequin, disc rendering on canvas and a sequin counter in the design-health panel. Real sequin eject commands are written to Tajima DST only (for sequin-head machines); every other format (EXP/JEF/PEC/PES/XXX/VP3) converts ejects to jumps while the thread tacking remains, matching pyembroidery's contingency. Actual sequin dropping requires a sequin-capable machine.
- **Automatic tie-in/tie-off:** three short lock stitches (0.6 mm) at every sew-segment boundary where the thread is cut — after a trim, color change or stop, and before the next one — like Wilcom's auto tie setting. Segments joined by a plain jump (thread never cut, e.g. sequin tacking) are left knot-free. Toggle in the settings panel.
- **Whole-design scaling with stitch recalculation:** one button scales every object around the design center and stitches regenerate at the same density automatically — the ESA-file advantage in Wilcom (scaling without quality loss), because designs are stored as parametric objects, not frozen stitches. Raw/imported stitch objects scale geometrically only, with a clear warning.
- **Short-stitch cleanup on import:** every opened stitch file (DST/EXP/JEF/PEC/PES/VP3/XXX) passes through a filter that drops stitches under 0.4 mm — the top cause of needle and thread breaks in downloaded designs. The open toast reports how many were removed; lock stitches (0.6 mm) and tacking are unaffected.
- **Satin Smart Corners:** automatic detection of sharp bends in a satin column (over 40° across a 3 mm window) and mitring: inner-rail penetrations converge into the corner point and the stitches fan out of it — removes the bunched short stitches at the turn (27% fewer in our measurement), Wilcom-style. Works with pull compensation and underlay, toggleable in settings. Known limit: if the two rails' corner points are far out of alignment the fan triangle widens — keep corner points aligned.
- **Short Stitching at narrow fill ends:** in tapered fill sections (rows narrower than 6 mm) stitches lengthen automatically up to 2.5x the nominal length, so narrow rows collapse into fewer, longer stitches instead of bunched short ones — the Wilcom Short Stitching idea. Measured on a tapered triangle: 12% fewer penetrations in the tip zone, wide areas completely unchanged. On by default, toggleable in settings. Underlay and motif fills are unaffected.
- **Fill row Offset Fraction:** alternate fill rows shift their penetrations by a quarter or half stitch so rows interleave like brickwork instead of stacking into visible columns — Wilcom's tatami Offset Fraction. Measured: 84% fewer between-row alignments with identical stitch count and full edge coverage. Three settings: none / quarter / half stitch (default). Underlay is not offset.
- **Closest-point sequencing + trim threshold:** the "arrange objects" button no longer just groups colors — it orders the objects inside each color group by greedy nearest neighbor (each object's entry closest to the previous exit), shortening the jump path between objects, Wilcom Closest-Point style. The jump-to-trim threshold is now adjustable in settings (jumps longer than it get a trim, default 5 mm) and is honored per object. The first object of each color stays fixed and color first-appearance order is preserved.
- **Lettering baseline warp:** text is no longer straight only — pick an upward arc, downward arc or wave with an amplitude in mm and the whole line bends (satin, fill or outline), Wilcom baseline-transform style. Works with shaped Arabic, bold and letter spacing. The warp keeps the text center in place and raises/lowers the ends.
- **Overlap removal between layers:** when a fill covers an earlier fill, the hidden lower-layer stitches are deleted (with a 0.8 mm safety inset inside the top shape's boundary) so bulk, puckering and sew time drop — Wilcom Remove Overlap style. The resulting gaps convert to jumps (or trims past the threshold) so no long stitch ever spans a removed region. On by default, toggleable in settings. Works between closed-ring objects (fills, stamps, applique, auto-satin).
- **Stitch-by-stitch simulation** with play/pause, speed, progress, dashed jumps, selectable hoop.
- **Export, 7 formats:** DST (Tajima), PES v1 and PES v6 (Brother), JEF (Janome), EXP (Melco), VP3 (Husqvarna Viking/Pfaff), XXX (Singer). Every export is immediately re-read and stitch/color counts compared in the UI.
- **Import** DST / EXP / JEF / PEC / PES (v1 and v6) / VP3 / XXX for viewing and simulation.
- **Project save/load** (JSON).

## Real-machine notes

- **Format per machine:** Tajima and most industrial machines = DST · Brother/Baby Lock = PES (v1 straight to the machine, v6 if you want to open it in PE-Design) · Janome/Elna = JEF · Melco = EXP · Husqvarna Viking/Pfaff = VP3 · Singer Futura = XXX.
- **Test before production:** sew a small design on scrap of the same fabric first; watch pull and coverage before running the full design.
- **Trims:** in DST, trims are sent as the Tajima-standard small-jump sequence; in JEF/EXP/PEC they are explicit commands. Some older machines ignore trim commands and just jump — that is normal.
- **Pull compensation:** start from the fabric preset; raise it if gaps appear between fill and outline after sewing, lower it if stitches overlap.
- **Density:** the value is row spacing in mm (smaller = fuller coverage). 0.4 mm is standard for cotton; leather needs wider spacing so it is not cut.
- **Hoop:** pick your hoop size in the panel; the outline turns red when the design exceeds it. Watch the design dimensions in the status bar before exporting.
- **Color order:** the color-change order in the file is your object order in the object list; order objects before exporting to minimize thread changes.

## Honest status

- Files are verified **by re-reading them with the project's own readers** and comparing stitches and positions (**81 automated tests** covering all 7 formats, stitch generation, auto-satin, holes, motif fills, cross-stitch, appliqué, design-health analysis, blend fills, photo-stitch and lettering masks), **plus an in-app interaction self-test** (`?selftest=1`) that builds a design, exports and re-reads all 7 formats, and exercises undo, vertex editing, presets and autosave inside the real browser. They have **not been run on a physical embroidery machine yet** — sew a test swatch before a production run.
- Auto-digitizing is assistive: complex images still need human judgment on density and angles.
- The program covers real digitizing fundamentals (fills, satin, lettering, machine formats) but is not a full Wilcom replacement: no 3D fabric simulation, no sequin/chenille modes, no vector font library (lettering traces rasterized system fonts).

## Open-source studied

- **Ink/Stitch** and **Embroidermodder 2** are GPL: we studied their **feature maps only**, not their code. Incorporating any of their code would require relicensing this project GPL; today the code is 100% original MIT.
- **pyembroidery** (MIT) was the reference for the file-format byte encodings and thread palettes, credited in each format module.

## Run

### Browser build (any device)
Open `dist/tatreez-studio.html`. No internet, no install.

### Windows (portable exe, no install)
GitHub Actions builds two portable executables per release:

| File | OS | Engine |
|---|---|---|
| `tatreez-studio-<version>-win7-x64.exe` | Windows 7 (also runs on 10/11) | Electron 22.3.27, last version supporting Windows 7 (Chromium 108) |
| `tatreez-studio-<version>-win10-11-x64.exe` | Windows 10/11 | current supported Electron |

The app is plain HTML/JS/CSS written for Chromium 108, so it runs unchanged on both.

## Develop

```bash
npm install        # tooling only; the app itself has zero dependencies
npm test           # 81 tests: 7 formats, stitch generation, auto-digitizing, auto-satin, blend fills, photo-stitch, lettering, cross-stitch, design health
npm run build      # bundles dist/tatreez-studio.html (single file)
npm run sample     # generates a demo design, exports all 7 formats, verifies by re-reading
npm start          # run the desktop app locally
npm run pack:win7  # build the Windows 7 portable exe locally
```

Layout: small modules in `src/` (stitch model, geometry, stitch generation, auto-satin, auto-digitizing, formats) bundled into one HTML file by `build.cjs`; the same files run under Node for tests.

## Roadmap ideas

- More motif patterns (geometric shapes, repeating library patterns).
- A library of ready vector embroidery fonts (direct satin instead of raster).
- Single-stitch editing (insert/delete one stitch), not only vertices.
- PhotoStitch.
- Multi-language UI.

Full Arabic user guide: [docs/USERGUIDE.ar.md](docs/USERGUIDE.ar.md)

- **Two-color blend fills:** any fill (with or without holes) can sew as two interleaved sparse layers in two colors — each at double spacing, offset by half — giving smooth shading with only one extra color change, with tests proving the rows never overlap.
- **PhotoStitch mode:** a photo option in the digitizing panel raises colors to 8-12, keeps fine detail (regions down to 0.5 mm² instead of 2), and orders layers light-first-dark-last the way photos sew — all fills.
- **Auto-digitizing from images:** k-means color reduction, component boundary tracing (Moore tracing + Douglas-Peucker), **hole detection inside regions** (rings, donuts) preserved in the stitches, and a suggested stitch type per region: fill, **auto-satin for thin shapes**, outline only, or skip.
- **Auto-satin columns:** converts any thin stroke (stem, crescent, thick line) into a variable-width satin column via rungs perpendicular to the shape's axis, with long-stitch splitting.
- **Manual digitizing:** running stitch, satin columns from two rails, tatami fill polygons, outlines — with **drag vertex editing**: drag any point, double-click an edge to insert a point, Delete removes one. Full **undo/redo** (Ctrl+Z / Ctrl+Y, 50 steps), **autosave** to browser storage with restore on open, object reorder/duplicate, zoom-to-fit, cursor readout, and a built-in help overlay.
- **Motif fills:** plain, wave, zigzag, scallop, diamond, chevron, or rope patterned fill rows, per object.
- **Design health panel:** stitch-length stats (min/avg/max), short-stitch, jump, trim and color-change counts, sew-time estimate at a selectable machine speed, and warnings (over-long stitches, too many short stitches, hoop overflow, too many color changes).
- **Hoop sizes:** 100×100, 130×180, 200×200, 200×300 mm; the hoop outline turns red when the design overflows it. On-canvas mm rulers.
- **Stitch-level editing:** any object can be exploded into raw stitch segments, then edited vertex by vertex with the same edit tool.
- **Batch export:** one click exports all 7 formats, each verified by re-reading.
- **Design transforms:** scale by percent, rotate by any angle, mirror horizontally/vertically, center in hoop — on any selected object (parametric objects regenerate their stitches, preserving quality), plus a one-click basting box around the whole design. Arabic-styled file pickers throughout.
- **Color-change optimizer:** one click regroups same-color objects (stable order within each color) and reports the color changes before and after.
- **Customer PNG preview:** exports a 1200×1200 render of the design on a light-fabric background, ready to send to a customer before sewing.
- **Snap-to-grid:** optional 1 mm snap while drawing.
- **Production worksheet:** a print/PDF sheet with the design preview, stats, size, hoop, time estimate, and the color sequence with stitch counts per color — hang it on the machine during the run.
- **Machine preview thumbnails:** PES/PEC exports carry real PEC graphics blocks (48×38, combined and per color), so the design preview shows on machine screens and in Brother software.
- **Touch / Android ready:** pointer-event canvas (draw with a finger), two-finger pinch zoom and pan, double-tap to finish/insert, on-screen undo/redo/finish/delete-vertex buttons, responsive layout with a slide-in settings panel on small screens, no hover-only features.
- **Cross-stitch:** turns any polygon into X cells on a grid with adjustable cell size, with clean jumps between rows.
- **Appliqué:** one object emits the full sequence: placement run, stop, tackdown run, stop, adjustable-width satin cover.
- **Arabic lettering:** any system font, **adjustable letter spacing**, bold option, and three stitch types — **per-glyph satin** (each letter becomes a variable-width satin column), fill, or outline; Arabic shaping via the browser engine.
- **SVG import** (paths sampled to runs).
- **Real stitch parameters:** density (row spacing), max stitch length, fill angle, pull compensation, underlay (edge walk + light zigzag), automatic splitting of over-long satin stitches, trim insertion on long jumps.
- **Fabric presets:** cotton, denim, terry, leather, silk — one click sets density, pull compensation, stitch length and underlay, applied to the selected object.
- **Machine thread charts:** Brother PEC (65 colors) and Janome JEF (79 colors) palettes with original names and numbers — click to adopt a color, or use "Snap all design colors to this chart" to re-map every object color to its nearest chart entry in one click (undoable).
- **Stitch-by-stitch simulation** with play/pause, speed, progress, dashed jumps, selectable hoop.
- **Export, 7 formats:** DST (Tajima), PES v1 and PES v6 (Brother), JEF (Janome), EXP (Melco), VP3 (Husqvarna Viking/Pfaff), XXX (Singer). Every export is immediately re-read and stitch/color counts compared in the UI.
- **Import** DST / EXP / JEF / PEC / PES (v1 and v6) / VP3 / XXX for viewing and simulation.
- **Project save/load** (JSON).

## Real-machine notes

- **Format per machine:** Tajima and most industrial machines = DST · Brother/Baby Lock = PES (v1 straight to the machine, v6 if you want to open it in PE-Design) · Janome/Elna = JEF · Melco = EXP · Husqvarna Viking/Pfaff = VP3 · Singer Futura = XXX.
- **Test before production:** sew a small design on scrap of the same fabric first; watch pull and coverage before running the full design.
- **Trims:** in DST, trims are sent as the Tajima-standard small-jump sequence; in JEF/EXP/PEC they are explicit commands. Some older machines ignore trim commands and just jump — that is normal.
- **Pull compensation:** start from the fabric preset; raise it if gaps appear between fill and outline after sewing, lower it if stitches overlap.
- **Density:** the value is row spacing in mm (smaller = fuller coverage). 0.4 mm is standard for cotton; leather needs wider spacing so it is not cut.
- **Hoop:** pick your hoop size in the panel; the outline turns red when the design exceeds it. Watch the design dimensions in the status bar before exporting.
- **Color order:** the color-change order in the file is your object order in the object list; order objects before exporting to minimize thread changes.

## Honest status

- Files are verified **by re-reading them with the project's own readers** and comparing stitches and positions (**81 automated tests** covering all 7 formats, stitch generation, auto-satin, holes, motif fills, cross-stitch, appliqué, design-health analysis, blend fills, photo-stitch and lettering masks), **plus an in-app interaction self-test** (`?selftest=1`) that builds a design, exports and re-reads all 7 formats, and exercises undo, vertex editing, presets and autosave inside the real browser. They have **not been run on a physical embroidery machine yet** — sew a test swatch before a production run.
- Auto-digitizing is assistive: complex images still need human judgment on density and angles.
- The program covers real digitizing fundamentals (fills, satin, lettering, machine formats) but is not a full Wilcom replacement: no 3D fabric simulation, no sequin/chenille modes, no vector font library (lettering traces rasterized system fonts).

## Open-source studied

- **Ink/Stitch** and **Embroidermodder 2** are GPL: we studied their **feature maps only**, not their code. Incorporating any of their code would require relicensing this project GPL; today the code is 100% original MIT.
- **pyembroidery** (MIT) was the reference for the file-format byte encodings and thread palettes, credited in each format module.

## Run

### Browser build (any device)
Open `dist/tatreez-studio.html`. No internet, no install.

### Windows (portable exe, no install)
GitHub Actions builds two portable executables per release:

| File | OS | Engine |
|---|---|---|
| `tatreez-studio-<version>-win7-x64.exe` | Windows 7 (also runs on 10/11) | Electron 22.3.27, last version supporting Windows 7 (Chromium 108) |
| `tatreez-studio-<version>-win10-11-x64.exe` | Windows 10/11 | current supported Electron |

The app is plain HTML/JS/CSS written for Chromium 108, so it runs unchanged on both.

## Develop

```bash
npm install        # tooling only; the app itself has zero dependencies
npm test           # 81 tests: 7 formats, stitch generation, auto-digitizing, auto-satin, blend fills, photo-stitch, lettering, cross-stitch, design health
npm run build      # bundles dist/tatreez-studio.html (single file)
npm run sample     # generates a demo design, exports all 7 formats, verifies by re-reading
npm start          # run the desktop app locally
npm run pack:win7  # build the Windows 7 portable exe locally
```

Layout: small modules in `src/` (stitch model, geometry, stitch generation, auto-satin, auto-digitizing, formats) bundled into one HTML file by `build.cjs`; the same files run under Node for tests.

## Roadmap ideas

- More motif patterns (geometric shapes, repeating library patterns).
- A library of ready vector embroidery fonts (direct satin instead of raster).
- Single-stitch editing (insert/delete one stitch), not only vertices.
- PhotoStitch.
- Multi-language UI.

Full Arabic user guide: [docs/USERGUIDE.ar.md](docs/USERGUIDE.ar.md)
