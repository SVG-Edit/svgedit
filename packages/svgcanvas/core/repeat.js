// Titles and descriptions are children of a link, but not extra shapes.
export const singleShape = link => {
  const shapes = Array.from(link.children).filter(child => !child.matches('title, desc, metadata'))
  return shapes.length === 1 ? shapes[0] : null
}

// A selected shape inside a link can paint above a selected sibling of the link.
export const cloneOriginals = (selection, currentGroup) => selection.map(element => {
  const parent = element.parentNode
  return parent?.localName === 'a' && parent !== currentGroup && singleShape(parent) === element
    ? parent
    : element
}).sort((a, b) => {
  if (a === b) return 0
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
})

/**
 * Count new cells for a repeat grid, returning zero for invalid or empty grids.
 * The first cell is the original selection.
 * @param {{ columns: number, rows: number, stepX: number, stepY: number }} options
 * @returns {number}
 */
export const repeatCount = options => {
  const { columns, rows, stepX, stepY } = options ?? {}
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1) return 0
  const cells = columns * rows
  if (cells > 100 || !Number.isFinite(stepX) || !Number.isFinite(stepY)) return 0
  // SVG transforms use floats. Reject steps that vanish or overflow the grid.
  if ((columns > 1 && !Math.fround(stepX)) || (rows > 1 && !Math.fround(stepY))) return 0
  if (!Number.isFinite(Math.fround((columns - 1) * stepX)) || !Number.isFinite(Math.fround((rows - 1) * stepY))) return 0
  return cells - 1
}
