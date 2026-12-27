/**
 * A shape can be styled by its own attributes, its group, its layer or a
 * style sheet. This asks the browser what that comes to.
 * @param {Element} elem - A shape on the canvas
 * @param {string} name - Name of the property, such as `fill`
 * @returns {string} The value, with opaque colors as `#rrggbb` and without `px`
 */
export const getDrawnStyle = (elem, name) => {
  // Wireframe view repaints every shape, so look past it
  const wireframe = elem.closest('#workarea.wireframe')
  wireframe?.classList.remove('wireframe')
  const value = getComputedStyle(elem).getPropertyValue(name)
  wireframe?.classList.add('wireframe')
  // Leave the ID in a gradient or pattern reference alone
  if (value.startsWith('url(')) return value.replace(/^url\("(.*?)"\)/, 'url($1)')
  return value
    .replace(/(\d)px\b/g, '$1')
    .replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb) =>
      '#' + rgb.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join(''))
}
