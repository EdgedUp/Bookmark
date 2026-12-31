# Package assembly generation (parsed IPC-2581 pins + outline)

## Architecture

```
IPC-2581 <Package> ── parser ──▶ IpcPackageDefinition
  <Pin> x/y (+primitive size)      pins[] (mm)
  <Outline><Polygon>               outlinePolygonsMm[] (mm, arcs tessellated)
  <AssemblyDrawing><Outline>       assemblyPolygonsMm[]
        │
        ▼
resolvePackageSpec ──▶ PackageSpec (pinPositions + thermalPads + outlinePolygonMm,
        │               centered frame; originOffsetMm restores placed origin)
        ├──▶ viewer: proceduralPackages (outline-extruded body, pin-driven
        │    columns/balls/lands/leads, thermal pads, lid/seal materials)
        └──▶ packageAssembly: NormalizedPackageSpec (schema v1, SHA-256 spec
             hash) → template resolver → multi-material solids
             (body / seal-ring / lid / terminals / thermal pads)
             → STEP AP214/AP242 (faceted B-rep, styled colors, mm)
             → CadQuery .py equivalent (cq.Assembly + cq.Color)
             → manifest JSON
```

CadQuery is unavailable in the browser/file:// runtime, so generation is
TypeScript. The exported `.py` reproduces the same assembly with
`cq.Assembly()` for downstream CadQuery/OCC use. Cylinders and balls are
faceted prisms in STEP; perimeter leads export as solder-foot solids
(the viewer draws the formed profile).

## Rules

- Terminal placement is driven by the parsed `<Pin>` coordinate list:
  depopulated grids, thermal/exposed pads (retained separately), and
  non-standard pinouts need no per-part overrides. Exact duplicate
  pins are deduped; same-number pins at different coordinates are kept.
- The outline polygon becomes the body only when its bbox plausibly
  matches the resolved body dimensions (`usableOutlinePolygon`);
  a materially larger ring is treated as a courtyard and rejected.
- Templates: `cga-columns`, `lga-lands`, `bga-balls`,
  `ceramic-flatpack`, `ceramic-qfp`, `qfp`, `flatpack`, `ceramic-dip`,
  `ceramic-discrete`, `perimeter-leads`, `chip-terminations`, `generic`.
  Procedural generation remains the fallback when IPC geometry is absent.
- Assemblies are cached by `schemaVersion:packageSpecKey` (LRU, 128).
- Exports go through the ExportGateway (`downloadTextFile`): redacted
  mode scrubs forbidden tokens and embeds the manifest as a Part 21
  comment (STEP) or `#` comment (Python) without corrupting syntax.

## Access

Load a board → Explore → 3D Models → expand a package group in
Package diagnostics → **STEP AP242** / **STEP AP214** /
**CadQuery .py** / **Manifest**.
