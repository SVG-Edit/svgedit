// Match individual shapes in the current editing context. Enter a group to
// search its contents, just as for Select All.
const shapes = 'circle,ellipse,line,path,polygon,polyline,rect,text'

export const canMatch = element => Boolean(element?.matches?.(shapes))

/**
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {'fill'|'stroke'|'type'} property
 * @returns {void}
 */
export const selectMatching = (canvas, property) => {
  const selected = canvas.getSelectedElements().filter(Boolean)
  const [source] = selected
  if (selected.length !== 1 || !canMatch(source)) return
  const parent = canvas.getCurrentGroup() || canvas.getCurrentDrawing().getCurrentLayer()
  // Wireframe temporarily overrides every shape's paint.
  const wireframe = source.closest('#workarea.wireframe')
  let matches
  try {
    wireframe?.classList.remove('wireframe')
    const value = element => property === 'type' ? element.localName : getComputedStyle(element)[property]
    const target = value(source)
    matches = canvas.getVisibleElements(parent).map(element => {
      // The editor selects the shape inside a single-child link.
      return element.localName === 'a' && element.childNodes.length === 1 ? element.firstChild : element
    }).filter(element => {
      if (!canMatch(element)) return false
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility !== 'visible') return false
      if (element.parentNode !== parent && getComputedStyle(element.parentNode).display === 'none') return false
      return value(element) === target
    })
  } finally {
    wireframe?.classList.add('wireframe')
  }
  if (matches.includes(source) && matches.length > 1) canvas.selectOnly(matches, true)
}
