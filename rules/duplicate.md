# DUPLICATE — Find a retraced edge after coordinate conversion

Map each straight segment to millimetres. Compare endpoint pairs independent of their direction. For equality only, round each coordinate to the nearest 0.000001 mm. Preserve the unrounded coordinates for measurements. Keep a reference to the first occurrence so a report can name both the original edge and the retraced edge.

A rectangle and a polygon can have different source text, point order, winding and parent transforms but exactly the same four physical edges. A single matching edge is enough to hold the job for review. Shared edges can be deliberate. Never remove geometry automatically.

This test only detects matching endpoint pairs. It does not establish that partially overlapping lines, curves or similar outlines are clear. The comparison grid is a numerical convention, not a statement about tool accuracy.
