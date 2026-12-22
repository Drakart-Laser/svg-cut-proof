# SCALE — Convert the viewport before measuring the drawing

Read the root SVG width and height independently. One inch is 25.4 mm, 96 CSS pixels or 72 points. A unitless root length counts as CSS pixels in this standalone profile. Reject percentages and missing dimensions because there is no external layout to resolve them. Do not use a monitor’s pixel density.

With a viewBox, divide each physical viewport length by the corresponding viewBox extent. The default xMidYMid meet mapping uses the smaller scale on both axes and centres the unused space. With preserveAspectRatio="none", use the two ratios separately. Without a viewBox each user unit is one CSS pixel. Apply local scale and translation before the root mapping.

For a 96 by 48 viewBox with a full-size rectangle, a 96 mm by 48 mm viewport yields 96 by 48 mm. A 96 px by 48 px viewport yields 25.4 by 12.7 mm. Matching numbers in the source are insufficient evidence of matching physical size.

References: https://www.w3.org/TR/SVG2/coords.html#ComputingAViewportsTransform and https://www.w3.org/TR/css-values-4/#absolute-lengths
