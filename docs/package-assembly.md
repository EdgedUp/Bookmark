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
             → STEP AP214/AP242 (analytic B-rep, styled colors, mm; packageStep.ts)
             → CadQuery .py equivalent (cq.Assembly + cq.Color)
             → manifest JSON
```

CadQuery is unavailable in the browser/file:// runtime, so generation is
TypeScript. The exported `.py` reproduces the same assembly with
`cq.Assembly()` for downstream CadQuery/OCC use. Columns/balls export as
analytic CYLINDRICAL_SURFACE/SPHERICAL_SURFACE solids; perimeter leads
export as formed foot/riser/shoulder solids (unformed families: single
foot). Template, outline provenance/confidence, pin-1, and evidence ride
DESCRIPTIVE_REPRESENTATION_ITEM metadata in the STEP file.

Validation: `stepValidation.ts` is an in-repo Part 21 structural parser
(refs, solids, colors, analytic surfaces, metadata, point bbox) used by
the corpus tests (CGA/BGA/CQFP/QFP). `realBoardModelValidation.test.ts`
runs the production parser/resolver over the bundled
`testcase10-RevC-Full.xml` sample (INCH, 56 placements, 5 packages:
BGA576, BGA484, SMC0805, SMC0402, PCIe connector) and checks exact IPC
pins, pin-1, body dims, outline verdicts, procedural-vs-assembly extents,
colors, KiCad alias honesty, and AP214/AP242 structure per group. No
OCC/CadQuery/FreeCAD is available in the browser or CI VM, so kernel
acceptance still needs one exported file opened downstream — do not
claim otherwise. Timothy's own board remains the final visual check.

Accessories: the overlay renders depth-only occluder boxes (board slab +
component AABBs, one InstancedMesh, off in X-ray) so accessories behind
board/components are hidden AABB-accurately. Fit clearance is exact
accessory-mesh-to-component-AABB via a triangle BVH (`meshBvh.ts`) when
the parsed mesh is available, and exact BVH-to-BVH mesh-to-mesh when
component triangles are supplied (`FitComponent.trianglesMm`, cached in a
bounded `TriangleBvhCache`), falling back to the AABB estimate.

Improvement core (`modelImprovement.ts`): deterministic vendor corpus
fixtures (Xpedition/KiCad/Altium/generic depop, thermal, courtyard,
mirrored, non-standard), resolver-confidence explanation (reasons,
warnings, fallback), persisted per-package overrides (template, material,
height, chamfer, pin-1 marking; sanitized, appStorage envelope),
alignment preview geometry (rotation + bottom-side mirror, pin-1),
instancing/LOD/memory planning, and deterministic visual-regression
views with tolerance RGBA frame compare. Assembly fidelity: chamfered
body corners, stepped lid profile, and a pin-1 marking solid ride the
manifest `fidelity` block. Diagnostics UI surfaces confidence, preview,
override editor, and the LOD plan per package group.

## Rules

- Terminal placement is driven by the parsed `<Pin>` coordinate list:
  depopulated grids, thermal/exposed pads (retained separately), and
  non-standard pinouts need no per-part overrides. Exact duplicate
  pins are deduped; same-number pins at different coordinates are kept.
- The outline polygon becomes the body only when its bbox plausibly
  matches the resolved body dimensions (`usableOutlinePolygon`);
  a materially larger ring is treated as a courtyard and rejected.
  AssemblyDrawing bounds likewise cannot replace an explicit/standard
  body (EIA chip, parsed-name, JEDEC/MIL) or an implausible-ratio body;
  they are often courtyard extents.
- `PackageSpec.pinOne` is normalized (-1..1 across the lead span), never
  mm. Exact pin-1 mm comes from the pin-1/A1 coordinate in
  `pinPositions` (or generated pins); assembly/preview/STEP metadata use
  that exact coordinate.
- Templates: `cga-columns`, `lga-lands`, `bga-balls`,
  `ceramic-flatpack`, `ceramic-qfp`, `qfp`, `flatpack`, `ceramic-dip`,
  `ceramic-discrete`, `perimeter-leads`, `chip-terminations`, `generic`.
  Procedural generation remains the fallback when IPC geometry is absent.
- Assemblies are cached by `schemaVersion:packageSpecKey:override` (LRU, 128).
- Exports go through the ExportGateway (`downloadTextFile`): redacted
  mode scrubs forbidden tokens and embeds the manifest as a Part 21
  comment (STEP) or `#` comment (Python) without corrupting syntax.

## Access

Load a board → Explore → 3D Models → expand a package group in
Package diagnostics → **STEP AP242** / **STEP AP214** /
**CadQuery .py** / **Manifest**.


> Validation note: STEP is structurally validated (Part 21 parser, corpus AP214/AP242); external OCC/CadQuery/FreeCAD kernel acceptance is not yet verified. Accessory fit now supplies component body-mesh triangles (assembly body/lid/seal solids anchored to the measured component box, terminals excluded) for BVH-to-BVH clearance when a resolved spec exists, else exact mesh-to-AABB; LOD/instancing is a diagnostics estimate, not live viewer InstancedMesh. Package overrides: material/height apply to the viewer procedural model and export; template/chamfer/pin-1-marking are export-fidelity fields, and are keyed by a stable package identity with legacy-key migration.
