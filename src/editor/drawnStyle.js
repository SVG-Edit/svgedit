// What can have a paint in a group, and where it isn't drawn itself
const PAINTED = 'path, rect, circle, ellipse, line, polyline, polygon, text, tspan, textPath'
const NOT_DRAWN = 'defs, clipPath, mask, marker, pattern, symbol'

/**
 * @param {Element} group
 * @returns {Element[]} The shapes and texts that are drawn in the group
 */
export const getDrawnShapes = group =>
  [...group.querySelectorAll(PAINTED)].filter(shape => !shape.closest(NOT_DRAWN))

/**
 * Wireframe view repaints every shape. This looks past it, once for all that is read.
 * @param {Element} elem - An element on the canvas
 * @param {Function} read - Reads the styles
 * @returns {any} What `read` returns
 */
export const withoutWireframe = (elem, read) => {
  const wireframe = elem.closest('#workarea.wireframe')
  wireframe?.classList.remove('wireframe')
  try {
    return read()
  } finally {
    wireframe?.classList.add('wireframe')
  }
}

/**
 * A shape can be styled by its own attributes, its group, its layer or a
 * style sheet. This asks the browser what that comes to.
 * @param {Element} elem - A shape on the canvas
 * @param {string} name - Name of the property, such as `fill`
 * @returns {string} The value, with opaque colors as `#rrggbb` and `px` removed from plain lengths. CSS calculations retain their units.
 */
export const getDrawnStyle = (elem, name) => {
  const value = withoutWireframe(elem, () => getComputedStyle(elem).getPropertyValue(name))
  // Keep quotes when the reference would be invalid in a bare CSS URL.
  if (value.startsWith('url(')) return value.replace(/^url\("([^"'()\\\s\p{Cc}]*)"\)/u, 'url($1)')
  // Removing px inside a calculation makes lengths like calc(2% + 4px) invalid.
  if (value.includes('(') && !value.startsWith('rgb(')) return value
  return value
    .replace(/(\d)px\b/g, '$1')
    .replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb) =>
      '#' + rgb.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join(''))
}
