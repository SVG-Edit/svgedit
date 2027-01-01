import SvgCanvas from '@svgedit/svgcanvas'

// Use the same viewport and unit conversions as the drawing being resized.
export const isValidPageLength = (attr, value, canvas) => {
  if (!SvgCanvas.isValidUnit(attr, value)) return false
  const length = canvas.convertToNum(attr, value)
  return Number.isFinite(length) && length > 0
}
