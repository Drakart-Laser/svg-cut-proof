# SIZE — Test the drawing against the requested dimensions

Require the intended width and height in millimetres from an independent job specification. Compute the union of the actual outline points after transforms. Compare its axis-aligned bounding box with the requested dimensions in order. The tolerance is inclusive and measured per axis. The sample jobs use 0.05 mm. Preserve the expected and measured values in the report.

An empty border can make a drawing smaller than the page. For example, a 100 by 50 mm page with a 5 mm inset on all sides has a 90 by 40 mm outline. A page-size comparison alone would miss the error.

Use HOLD when either measurement differs by more than the tolerance or when any point falls outside the viewport. A match only covers the outline centreline. It says nothing about stroke width, material removal, machine settings or the dimensions after fabrication.
