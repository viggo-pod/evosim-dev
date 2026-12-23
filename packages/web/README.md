# Browser workbench (Wave 1–3 slice)

This is the in-browser workbench, not the Rust workspace. It covers the Wave 1–2 behaviors that are implemented (ontology, BLAKE3 content identity, 15 layouts, lexical search) and the Wave 3 guard slice (access-level pushdown, protected paths, optimistic lock, quiescent snapshot, checkpoint rollback, MCP bind checks).

Wave 0, the rest of Wave 2 (Cytoscape, FTS5, LanceDB, JSON Canvas), and Waves 4–5 are not in this tree.

## Layout

`src/` uses the `@/` alias pointed at this folder's `src/`. The route entry is `src/routes/index.tsx`.

Runtime dependencies used by this slice: `react`, `zustand`, `lucide-react`, `@noble/hashes`.

Tailwind tokens expected by the chrome: `bg`, `fg`, `muted`, `surface`, `border`, `primary`, `primary-fg`, `danger`.

## Checks

From a TypeScript runner that can import these files:

```sh
node --experimental-strip-types --test src/lib/evosim/engine/engine.test.ts src/lib/evosim/engine/wave3.test.ts
```
