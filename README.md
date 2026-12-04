# Tatreez Studio

Arabic-first embroidery and sewing design software. Free, fully offline, original code by **Fateh Rezzig**, MIT licensed. (Arabic readme: [README.ar.md](README.ar.md))

## Features

- **Auto-digitizing from images:** k-means color reduction, component boundary tracing (Moore tracing + Douglas-Peucker), **hole detection inside regions** (rings, donuts) preserved in the stitches, and a suggested stitch type per region: fill, **auto-satin for thin shapes**, outline only, or skip.
- **Auto-satin columns:** converts any thin stroke (stem, crescent, thick line) into a variable-width satin column via rungs perpendicular to the shape's axis, with long-stitch splitting.
- **Manual digitizing:** running stitch, satin columns from two rails, tatami fill polygons, outlines — with **drag vertex editing**: drag any point, double-click an edge to insert a point, Delete removes one. Full **undo/redo** (Ctrl+Z / Ctrl+Y, 50 steps), **autosave** to browser storage with restore on open, object reorder/duplicate, zoom-to-fit, cursor readout, and a built-in help overlay.
- **Motif fills:** plain, wave, zigzag, scallop, or diamond patterned fill rows, per object.
- **Cross-stitch:** turns any polygon into X cells on a grid with adjustable cell size, with clean jumps between rows.
- **Appliqué:** one object emits the full sequence: placement run, stop, tackdown run, stop, adjustable-width satin cover.
- **Arabic lettering:** any system font, **adjustable letter spacing**, bold option, text to fill or outline stitches; Arabic shaping via the browser engine.
- **SVG import** (paths sampled to runs).
- **Real stitch parameters:** density (row spacing), max stitch length, fill angle, pull compensation, underlay (edge walk + light zigzag), automatic splitting of over-long satin stitches, trim insertion on long jumps.
- **Fabric presets:** cotton, denim, terry, leather, silk — one click sets density, pull compensation, stitch length and underlay, applied to the selected object.
- **Machine thread charts:** Brother PEC (65 colors) and Janome JEF (79 colors) palettes with original names and numbers — click to adopt a color.
- **Stitch-by-stitch simulation** with play/pause, speed, progress, dashed jumps, 100×100 mm hoop.
- **Export, 7 formats:** DST (Tajima), PES v1 and PES v6 (Brother), JEF (Janome), EXP (Melco), VP3 (Husqvarna Viking/Pfaff), XXX (Singer). Every export is immediately re-read and stitch/color counts compared in the UI.
- **Import** DST / EXP / JEF / PEC / PES (v1 and v6) / VP3 / XXX for viewing and simulation.
- **Project save/load** (JSON).

## Real-machine notes

- **Format per machine:** Tajima and most industrial machines = DST · Brother/Baby Lock = PES (v1 straight to the machine, v6 if you want to open it in PE-Design) · Janome/Elna = JEF · Melco = EXP · Husqvarna Viking/Pfaff = VP3 · Singer Futura = XXX.
- **Test before production:** sew a small design on scrap of the same fabric first; watch pull and coverage before running the full design.
- **Trims:** in DST, trims are sent as the Tajima-standard small-jump sequence; in JEF/EXP/PEC they are explicit commands. Some older machines ignore trim commands and just jump — that is normal.
- **Pull compensation:** start from the fabric preset; raise it if gaps appear between fill and outline after sewing, lower it if stitches overlap.
- **Density:** the value is row spacing in mm (smaller = fuller coverage). 0.4 mm is standard for cotton; leather needs wider spacing so it is not cut.
- **Hoop:** the default grid is 100×100 mm; watch the design dimensions in the status bar before exporting.
- **Color order:** the color-change order in the file is your object order in the object list; order objects before exporting to minimize thread changes.

## Honest status

- Files are verified **by re-reading them with the project's own readers** and comparing stitches and positions (**38 automated tests** covering all 7 formats, stitch generation, auto-satin, holes, motif fills, cross-stitch and appliqué), **plus an in-app interaction self-test** (`?selftest=1`) that builds a design, exports and re-reads all 7 formats, and exercises undo, vertex editing, presets and autosave inside the real browser. They have **not been run on a physical embroidery machine yet** — sew a test swatch before a production run.
- Auto-digitizing is assistive: complex images still need human judgment on density and angles.
- The program covers real digitizing fundamentals (fills, satin, lettering, machine formats) but is not a full Wilcom replacement: no PhotoStitch yet, no 3D fabric simulation, no vector font library.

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
npm test           # 38 tests: 7 formats, stitch generation, auto-digitizing, auto-satin, cross-stitch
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
