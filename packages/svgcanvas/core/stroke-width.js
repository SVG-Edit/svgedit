/**
 * @module stroke-width keeps strokes with nothing but a width visible.
 * @license MIT
 */

/**
 * @param {string|number} val - A stroke width, with or without a unit
 * @returns {boolean}
 */
export const isZeroStrokeWidth = (val) =>
  // parseFloat() reads 0x10 as 0, while the field and attribute take it as 16
  Number.parseFloat(val) === 0 && !/^\s*0[box]/i.test(val)

/**
 * Widens a zero current stroke width before a line or path is drawn, which would
 * otherwise be invisible. Storing it keeps the preview and the finished element
 * in step, and the event lets the editor show it.
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @fires module:svgcanvas.SvgCanvas#event:strokeWidthWidened
 * @returns {void}
 */
export const widenZeroDrawingStroke = (canvas) => {
  if (isZeroStrokeWidth(canvas.getStyle?.()?.stroke_width)) {
    canvas.setCurShape('stroke_width', 1)
    // Drawing uses shape properties even if a text element was selected before.
    canvas.curProperties = canvas.getStyle()
    canvas.call('strokeWidthWidened', 1)
  }
}
