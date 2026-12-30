/**
 * @module stroke-width keeps strokes with nothing but a width visible.
 * @license MIT
 */

/**
 * @param {string|number} val - A stroke width, with or without a unit
 * @returns {boolean}
 */
export const isZeroStrokeWidth = (val) => Number.parseFloat(val) === 0

/**
 * Widens a zero current stroke width before a line or path is drawn, which would
 * otherwise be invisible. Storing it keeps the preview, the finished element and
 * the stroke width field in step.
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @returns {void}
 */
export const widenZeroDrawingStroke = (canvas) => {
  if (isZeroStrokeWidth(canvas.getStyle?.()?.stroke_width)) {
    canvas.setCurShape('stroke_width', 1)
  }
}
