# SVG cut proof

Knolo V5 [image](pack/knowledge.v5) and [manifest](pack/manifest.json)

- SHA-256 9f6effa26f9853a0766e61a4a667b0e270c604c405afbf327313380d8b25cb1c
- State root sha256-3cbeb8d937b19cab06d37d814e29897ffd4234a5bb3e474da114e89d5beefbbe

Each row links a redacted bundle to the first result of knolo_search over MCP stdio.

| Query | Retrieved rule | Receipt | Verification |
| --- | --- | --- | --- |
| viewport | [SCALE — Convert the viewport before measuring the drawing](../rules/scale.md) | [qr_6bad6111f4d342b3a4b89f3c](scale.bundle.json) | record-and-replay |
| retraced | [DUPLICATE — Find a retraced edge after coordinate conversion](../rules/duplicate.md) | [qr_445c07fccf1b4deca33c8bbe](duplicate.bundle.json) | record-and-replay |
| unsupported | [SCOPE — Return REVIEW on unsupported input](../rules/scope.md) | [qr_16b7168a194f44449b412d06](scope.bundle.json) | record-and-replay |
| dimensions | [SIZE — Test the drawing against the requested dimensions](../rules/contract.md) | [qr_26391659ac6c471589ac58ae](contract.bundle.json) | record-and-replay |

[CLI citations](citations.json) bind the bundle bytes to the image. They verify retrieval integrity only. They cannot certify the SVG or the physical result.
