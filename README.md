# SVG cut proof

Two drawings look like the same rectangle. One measures 96 × 48 mm. The other measures 25.4 × 12.7 mm. A third draws all four sides twice. This local checker shows the difference, names each repeated edge and links each decision to a rule in a pinned Knolo knowledge pack.

## Try it

Use Node 22.13 or later. Package installation needs the npm registry. The tests, checker and receipt replay run locally.

~~~sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
node demo.mjs --verify
node check.mjs fixtures/clean.svg 96 48
~~~

Substitute a sample below. Supply the intended width and height in millimetres from the job specification. An optional fourth argument sets the per-axis tolerance, which defaults to 0.05 mm. A HOLD or REVIEW deliberately returns a nonzero exit code.

| Sample | Outcome | Reason | Exit |
| --- | --- | --- | --- |
| [clean.svg](fixtures/clean.svg) | MATCH | The outline measures 96 × 48 mm. | 0 |
| [pixels.svg](fixtures/pixels.svg) | HOLD | The same numbers in pixels yield 25.4 × 12.7 mm. | 1 |
| [double.svg](fixtures/double.svg) | HOLD | A transformed polygon retraces all four edges in reverse. | 1 |
| [curve.svg](fixtures/curve.svg) | REVIEW | A curved path is outside this profile. | 2 |

For example, `node check.mjs fixtures/double.svg 96 48` identifies the original and repeated edges by shape position and edge number. First check those pairs in the drawing. Two parts may intentionally share an edge. The tool never edits or sends the file.

## Check the evidence

[Pack](proof/pack/knowledge.v5) · [Manifest](proof/pack/manifest.json) · [Verification table](proof/evidence.md) · [CLI citations](proof/citations.json)

~~~text
SHA-256     9f6effa26f9853a0766e61a4a667b0e270c604c405afbf327313380d8b25cb1c
stateRoot   sha256-3cbeb8d937b19cab06d37d814e29897ffd4234a5bb3e474da114e89d5beefbbe
~~~

`node demo.mjs --verify` rebuilds the V5 image from four [source rules](rules/) with Knolo CLI 6.2.11. It pins the local mount, starts MCP 0.2.4 over stdio and checks the first result for each query. It compares fresh search results with the recorded receipt, runs `knolo receipt verify` and `knolo receipt cite`, then checks the saved evidence byte for byte.

To generate a new set, run `npm run demo` on a working copy. It replaces the evidence using `knolo receipt export --redact`. New searches have fresh receipt IDs and timestamps. The image stays the same. Only the four rules enter the pack. Drawings never pass through MCP.

Each JSON report links to the saved rule lookups. A verified receipt establishes which rule the search retrieved. The geometric tests independently check the implementation. Neither verifies a buyer’s intent or authorises machining.

## Scope

- [Scale](rules/scale.md) uses explicit root units of mm, cm, in, pt or CSS pixels. With a viewBox, use centred meet or none. Child coordinates use numeric user units.
- [Dimensions](rules/contract.md) use the combined centreline bounds after translation and scaling. Points outside the viewport also trigger HOLD.
- [Duplicate edges](rules/duplicate.md) match whole endpoint pairs on a 0.000001 mm comparison grid. Partial overlaps, near matches and intersections can escape this test.
- [Review](rules/scope.md) takes precedence over measurements. Use UTF-8 standalone SVG with the SVG namespace, up to 1 MiB and 20,000 vertices. Groups, plain rectangles, polygons and one closed absolute M/L outline per path are supported. Hidden groups, style attributes, references, rotations, curves, unrecognised elements and ambiguous dimensions require manual review.

Every outline counts regardless of colour. The report excludes stroke width, kerf and material effects. Always inspect the imported drawing in its destination software.

This project was built with AI assistance for [Knolo challenge #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). All examples are original synthetic drawings. Drakart-Laser releases this contribution under the [Apache License 2.0](LICENSE).
