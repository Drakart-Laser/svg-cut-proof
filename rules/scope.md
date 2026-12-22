# SCOPE — Return REVIEW on unsupported input

Accept only explicitly sized, standalone SVG documents containing groups, non-rounded rectangles, polygons and a single closed outline per path made with absolute M and L and a closing Z. Group and shape transforms may use translate and scale. All geometry is treated as proposed centreline cuts. Colour and stroke appearance do not classify operations.

Missing dimensions, external resources, inherited stylesheets, text, curves, open paths, clipping, hidden layers, references and unrecognised transforms require independent review. Do not skip unsupported content and issue a clean result for what remains. A parsing failure also yields REVIEW.

The order is REVIEW for an unsupported document, HOLD for a supported document with discrepancies, and MATCH only for a supported document with no detected discrepancy. MATCH never authorises a machine operation. A verified knowledge receipt identifies the retrieved rule. It cannot prove that the drawing represents the buyer’s intent.
