// Percentage widths use the normalized diagonal of the nearest SVG viewport
// in user units. Its screen size also includes the editor's zoom.
export const strokeLength = (elem, width) => {
  if (!width.endsWith('%')) return parseFloat(width)
  const svg = elem.ownerSVGElement
  if (!svg) return 0
  const box = svg.viewBox?.baseVal
  const diagonal = box?.width && box.height
    ? Math.hypot(box.width, box.height)
    : Math.hypot(svg.width.baseVal.value, svg.height.baseVal.value)
  return parseFloat(width) / 100 * diagonal / Math.SQRT2
}
