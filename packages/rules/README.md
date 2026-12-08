# @gm-bangkok/rules

`bundle/bkk-2556-bma2569-p3.json` is the rule bundle for zone พ.3: the Bangkok Comprehensive Plan 2556 as amended by BMA Ordinance 2569, plus MR 33/50, MR 55/68 and BMA Building Control Ordinance 2544. `@gm-bangkok/sdk` evaluates it. Rule data is written in `src/spec.ts`, and `src/build.ts` turns it into the bundle by cutting each rule's Thai text out of its manifest source. The bundle is generated, so edit spec.ts and rebuild instead of editing the JSON.

## Rule record

| field        | meaning                                                                                                                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | stable id, `<instrument>.<clause>[.<para/item>]`, e.g. `plan2556.cl20.p2.9`, `mr55.cl44`                                                                                     |
| `layer`      | `zone`, `road`, `transit`, `use-size`, `bonus` or `building-control`                                                                                                         |
| `applies`    | applicability, e.g. building type, floor-area tier, high-rise / extra-large                                                                                                  |
| `constraint` | `kind` plus numeric parameters; the engine switches on `kind`                                                                                                                |
| `citation`   | instrument, clause in English and Thai, and `amendedBy` when an amendment replaced the text                                                                                  |
| `thai[]`     | verbatim excerpts: manifest file id, sha256, pdf page, printed page, text, `read` (`text-layer` or `ocr`), and `adjudications` for OCR misreadings fixed from the page image |
| `gloss`      | English summary, always `authoritative: false`                                                                                                                               |
| `notes`      | interpretation, open questions, consultant comparisons                                                                                                                       |

The bundle header also records `version`, `inForceFrom`, `sources` (manifest file id, sha256 and role of every file read), `amendmentReview` (the plan correction notice, Ordinance 2569, MR 42, 50, 58, 61, 66, 68 and 69, and whether each touches a clause used) and `subZoneCheck`.

## Commands (from the repository root)

- `pnpm rules:ocr` OCRs scanned pages with macOS Vision at 2x and 3x, cached in `.data/rules/ocr`.
- `pnpm rules:build` regenerates the bundle.
- `pnpm rules:check` checks every file hash against `packages/legal-etl/manifest.json` and finds every Thai excerpt again: in a fresh text-layer read, or in both OCR scales for scanned pages. Every OCR correction needs at least two independent reads. The command exits 1 on any miss.
