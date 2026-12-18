# Blueprint artifact kit — contract

Code Atlas draws the project root, a folder and a file as one blueprint: a core in the
middle and a bounded set of artifacts around it. Today the artifacts are **prototypes
built from primitives** in `src/features/code-atlas/components/world/blueprint/Artifacts.tsx`,
so the information design can be judged. This is the contract for replacing them with
authored models, with no other code change.

## One GLB per asset key

`core`, `dock`, `component`, `service`, `imports`, `data`, `gateway`, `output`, `types`,
`constants`, `state`, `hooks`, `effects`, `function`, `tests`, `slab`
(`AssetKey` in `src/features/code-atlas/lib/blueprint-model.ts`).

| Key | Stands for |
| --- | --- |
| `core` | the project, or the open folder |
| `dock` | a real folder (or an unknown module) |
| `component` | a UI component or screen |
| `service` | a service / business logic |
| `imports` | a file's imports |
| `data` | a data model or store |
| `gateway` | an API route or entry point |
| `output` | render / return / exports |
| `types` | types and interfaces |
| `constants` | constants and config |
| `state` | state held by the file |
| `hooks` | hooks / lifecycle |
| `effects` | effects and I/O |
| `function` | a function |
| `tests` | tests |
| `slab` | a file with no known role (a neutral document slab; never a made-up meaning) |

## Model rules

- glTF 2.0 binary, **Y-up**, origin at the **centre of the base**, resting on y = 0.
- About a **3-unit footprint** (it stands on a 4.2-unit pad) and at most ~2.5 units tall.
- Silhouette first: it must read as that role before colour is applied. No baked text.
- Neutral, **named materials** (`body`, `body_light`, `panel`, `dark`, `accent`). The app
  tints `accent` violet only on the selected artifact; idle artifacts don't glow.
- Low poly (a few hundred triangles), no textures, no extensions, shared materials.
- One model per key, instanced. Never one model per file.

The silhouettes are chosen by `assetKey`, which is presentation only: changing a model never
changes a node id, a count, or a source location.
