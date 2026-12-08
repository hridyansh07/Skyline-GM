# GM-Bangkok monorepo

A browser tool for a Bangkok developer. Input: a plot drawn on a map, its zone, its road, and the building type. Output: the rules that apply, the 3D envelope, and concept designs with pass/fail checklists. Scope: one zone, พ.3 (red/commercial) in the 2013 Bangkok Comprehensive Plan, with an old/new toggle against the draft 4th revision (พ.3 maps mostly to พ.5).

## Standing rules

- Never keep work in /tmp or scratch folders. Raw downloads, PDFs and caches go in `.data/` (gitignored). Code and small derived outputs are committed.
- Exception: `packages/bangkok-map/public/assets/` is committed fixed map output with a source and checksum manifest. Refresh it only by explicitly running the offline ETL and committing the new snapshot.
- No LLM in the runtime path. Rules are data, each carrying its clause citation and original Thai text.
- Law text is the authority. GIS attributes are known to be wrong in places (road widths, OSR values; the setback and height fields are all 0).
- No unit tests for now. The only tests are golden fixtures: the reference buildings (and negative cases derived from them) differentially tested against the rule engine. Unit tests add noise at this stage; this rule stays until there is a working UI, and the user will lift it explicitly.
- Rules stack in layers: zone → road ROW → transit 500 m node → building type and size tier → building control (MR 55, MR 33/50, BMA ordinance 2544). Every layer applies; the strictest binds.

## TypeScript code

- TypeScript, not JavaScript, built with TypeScript 7. Browser code compiles with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals` and `noUnusedParameters`, and a `lib` no newer than its target, so later built-ins fail to compile:
  - The SDK (`packages/sdk`) targets ES2015 ESM with `lib: ["es2015"]` (see `packages/sdk/tsconfig.json`).
  - The map app (`packages/bangkok-map`) targets ES2016 with `lib: ["es2016", "dom", "dom.iterable"]`, and Vite builds it with `build.target: "es2016"`. ES2015 is the lowest it may go. Its Node build scripts (`tsconfig.node.json`) target ES2022 with the same strict flags.
- The root pins TypeScript 6 for ESLint only, because typescript-eslint does not support TypeScript 7.
- Use TS enums for static vocabularies known at build time: the zone and its sub-areas, the golden fixtures and their road names, stations and landmarks, rule ids, layers, check status, use, green-area basis, public status, governing reason. Build catalogs only from data in this repo; never invent stations, names or coordinates. User-drawn inputs (a drawn plot's roads) stay plain data.
- Prefer classes whose constructor and methods take one options object, e.g. `new RuleEngine({ bundleJson })` and `engine.evaluate({ plot, building, options })`.
- Validate inputs strictly at the boundary: no silent defaults; every problem is a typed `ValidationError` issue.
- The browser SDK (`packages/sdk`) has no runtime dependencies and no `node:` imports outside `examples/`.
- `pnpm lint` (ESLint flat config, typescript-eslint recommended) and `pnpm format:check` (Prettier) cover the whole repository and must pass.
- The no-unit-tests rule above applies: golden fixtures, run through the SDK by `pnpm golden`, are the only tests.

## Ground truth

`research/reference-buildings.md` holds three approved buildings in พ.3 with consultant-calculated and BMA-confirmed figures, with EIA page references. These are the golden test vectors for the rule engine.
