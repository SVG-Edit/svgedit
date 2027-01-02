import { strokeLength } from '@svgedit/svgcanvas/core/stroke-length.js'
import { withoutWireframe } from './drawnStyle.js'

// Match individual shapes in the current editing context. Enter a group to
// search its contents, just as for Select All.
const shapes = 'circle,ellipse,line,path,polygon,polyline,rect,text'

const matchingShape = element => {
  if (element?.localName === 'a') {
    const children = Array.from(element.children).filter(child => !child.matches('title,desc,metadata'))
    if (children.length !== 1) return null
    element = children[0]
  }
  return element?.matches?.(shapes) ? element : null
}

export const canMatch = element => Boolean(matchingShape(element))

// Computed widths can still contain percentages. Resolve them against the
// viewport and ignore roundoff from the normalized diagonal.
const outlineWidth = (element, style) => {
  if (style.stroke === 'none') return null
  const width = strokeLength(element, style.strokeWidth)
  return width > 0 ? width : null
}

export const canMatchWidth = element => {
  const shape = matchingShape(element)
  return shape && withoutWireframe(shape, () => outlineWidth(shape, getComputedStyle(shape)) !== null)
}

/**
 * @param {module:svgcanvas.SvgCanvas} canvas
 * @param {'fill'|'stroke'|'stroke_width'|'type'} property
 * @returns {void}
 */
export const selectMatching = (canvas, property) => {
  if (canvas.getMode() === 'pathedit') return
  const selected = canvas.getSelectedElements().filter(Boolean)
  const source = matchingShape(selected[0])
  if (selected.length !== 1 || !source) return
  const parent = canvas.getCurrentGroup() || canvas.getCurrentDrawing().getCurrentLayer()
  if (!parent) return
  // display is not inherited. Check shared ancestors once per command.
  for (let node = parent; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return
  }
  // Wireframe temporarily overrides every shape's paint.
  const wireframe = source.closest('#workarea.wireframe')
  const matches = []
  let includesSource = false
  try {
    wireframe?.classList.remove('wireframe')
    const value = (element, style) => {
      if (property === 'type') return element.localName
      if (property === 'stroke_width') return outlineWidth(element, style)
      return style[property]
    }
    const target = value(source, getComputedStyle(source))
    if (target === null) return
    for (const object of canvas.getVisibleElements(parent)) {
      const shape = matchingShape(object)
      if (!shape) continue
      if (shape !== object && getComputedStyle(object).display === 'none') continue
      const style = getComputedStyle(shape)
      if (style.display === 'none' || style.visibility !== 'visible') continue
      const candidate = value(shape, style)
      if (property === 'stroke_width') {
        if (candidate === null || Math.abs(candidate - target) > Number.EPSILON * Math.max(candidate, target)) continue
      } else if (candidate !== target) continue
      if (shape === source) includesSource = true
      // Let the normal selection code handle links as it would on click.
      matches.push(object)
    }
  } finally {
    wireframe?.classList.add('wireframe')
  }
  if (includesSource && matches.length > 1) canvas.selectOnly(matches, true)
}
