// Percentage widths use the normalized diagonal of the nearest SVG viewport
// in user units. Its screen size also includes the editor's zoom.
export const strokeLength = (elem, width) => {
  if (/^(?:calc|min|max|clamp)\(/.test(width)) {
    // A circle radius resolves percentages against the same normalized diagonal.
    const circle = elem.ownerDocument.createElementNS(elem.namespaceURI, 'circle')
    circle.style.setProperty('all', 'initial', 'important')
    circle.style.setProperty('r', width, 'important')
    elem.parentNode.append(circle)
    try {
      return circle.getBBox().width / 2
    } finally {
      circle.remove()
    }
  }
  if (!width.endsWith('%')) return parseFloat(width)
  const svg = elem.ownerSVGElement
  if (!svg) return 0
  const box = svg.viewBox?.baseVal
  const diagonal = box?.width && box.height
    ? Math.hypot(box.width, box.height)
    : Math.hypot(svg.width.baseVal.value, svg.height.baseVal.value)
  return parseFloat(width) / 100 * diagonal / Math.SQRT2
}
