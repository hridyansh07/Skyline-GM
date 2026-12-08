# GM-Bangkok monorepo

A browser tool for a Bangkok developer. Input: a plot drawn on a map, its zone, its road, and the building type. Output: the rules that apply, the 3D envelope, and concept designs with pass/fail checklists. Scope: one zone, พ.3 (red/commercial) in the 2013 Bangkok Comprehensive Plan, with an old/new toggle against the draft 4th revision (พ.3 maps mostly to พ.5).

## Standing rules
- Never keep work in /tmp or scratch folders. Raw downloads, PDFs and caches go in `.data/` (gitignored). Code and small derived outputs are committed.
- No LLM in the runtime path. Rules are data, each carrying its clause citation and original Thai text.
- Law text is the authority. GIS attributes are known to be wrong in places (road widths, OSR values; the setback and height fields are all 0).
- No unit tests for now. The only tests are golden fixtures: the reference buildings (and negative cases derived from them) differentially tested against the rule engine. Unit tests add noise at this stage; this rule stays until there is a working UI, and the user will lift it explicitly.
- Rules stack in layers: zone → road ROW → transit 500 m node → building type and size tier → building control (MR 55, MR 33/50, BMA ordinance 2544). Every layer applies; the strictest binds.

## Ground truth
`research/reference-buildings.md` holds three approved buildings in พ.3 with consultant-calculated and BMA-confirmed figures, with EIA page references. These are the golden test vectors for the rule engine.
