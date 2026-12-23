# Browser workbench (Wave 1–3 slice)

The visible app is the order-fulfillment canvas: light workspace, hierarchy / mind-map layouts, node catalog, and detail pane. Engine behavior for ontology, BLAKE3, lexical search, and the Wave 3 guard slice is still in `src/lib/evosim`.

Wave 0, the rest of Wave 2 (Cytoscape, FTS5, LanceDB, JSON Canvas), and Waves 4–5 are not in this tree.

## Layout

`src/` uses the `@/` alias pointed at this folder's `src/`. The route entry is `src/routes/index.tsx`. Theme tokens live in `src/styles.css`.

Runtime dependencies used by this slice: `react`, `zustand`, `lucide-react`, `@noble/hashes`.

## Checks

```sh
node --experimental-strip-types --test src/lib/evosim/engine/engine.test.ts src/lib/evosim/engine/wave3.test.ts
```
