# Code Atlas asset kit

The district buildings Code Atlas places on its world. Each model is one
district archetype; the semantic graph picks which one a district gets
(`DISTRICT_STYLES` in `src/features/code-atlas/lib/atlas-layout.ts`). The
city is never generated per file and never read back into the graph.

| Model                  | District role | Accent  | Triangles | Size   |
| ---------------------- | ------------- | ------- | --------- | ------ |
| `services_forge.glb`   | services      | #38ffb0 | 3,432     | 73 KiB |
| `controller_spire.glb` | controllers   | #53a0ff | 3,624     | 76 KiB |
| `api_terminal.glb`     | api           | #42e8ff | 3,148     | 66 KiB |
| `component_arcade.glb` | ui            | #c678ff | 3,244     | 68 KiB |
| `database_vault.glb`   | data          | #ff6f61 | 4,644     | 92 KiB |

All five share one footprint: 9.2 × 9.2 units, base at y ≈ −0.17. They are
glTF 2.0 with no extensions, one node per material (`ground`, `platform`,
`facade`, `roof`, `steel`, `blackglass` and the accent colours), and the
accent materials carry their glow as `emissiveFactor`.

File towers inside a district are not models. They're drawn in code
(`components/world/FileTower.tsx`) in the same palette, so a district with
hundreds of files costs boxes, not meshes.

The accents follow the spec's palette (services mint, API cyan, data coral, UI violet,
controllers blue; domain and core gold). Regenerating needs `trimesh` and `numpy`; the
triangle counts above come from the generator and don't change with colour.

## Cut-away building (`cutaway/`)

`cutaway/cutaway_office.glb` is the building a district opens as: a lobby, seven
furnished storeys and a roof, ~20k triangles, original and procedural
(`cutaway/generate_cutaway.py`, needs `trimesh` and `numpy`). It is **Z-up**,
unlike the district models, so `BuildingScene` turns each part upright.

Meshes are named `GROUP__part__material`; the groups are `BASE_Foundation`,
`F01_Monitoring` … `F07_Tests` and `ROOF_Hvac`. The app does not use the
floors' names. It treats the seven storeys as interchangeable templates,
stacks as many as a folder has floors (at most 8), picks templates from the
folder's id, and slides the roof to the top. `model_manifest.json` holds the
mockup's demo floor names and counts; they are illustrative, never project data.

## Source and licence

- `build_assets.py` generates every model from code (`pip install trimesh
numpy`, then `python build_assets.py`). Change a model there and re-export;
  don't hand-edit the `.glb`.
- All geometry is procedural and original, written for Lazify. No third-party
  models, textures or scans are included, so there is nothing to attribute.
- These are prototype-quality: a working pipeline, not final art. Raising the
  quality (authored detail, baked light, LODs) happens here, model by model.
