import { getDrawnStyle } from '../../drawnStyle.js'
import { validatePlan } from './planner.js'

const shapes = 'rect,circle,ellipse,line,path,polygon,polyline,text'
const normalize = hex => hex.toLowerCase().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3')

export function getScope (canvas) {
  const drawing = canvas.getCurrentDrawing()
  const parent = canvas.getCurrentGroup() || drawing.getCurrentLayer()
  const selection = canvas.getSelectedElements().filter(Boolean)
  const roots = []
  const elements = []
  const hidden = style => style.display === 'none' || Number(style.opacity) === 0
  const visit = node => {
    const style = getComputedStyle(node)
    if (hidden(style) || drawing.isInLockedLayer(node)) return
    // A descendant can override inherited visibility, but not display or opacity.
    if (node.matches('g,a,svg,switch')) Array.from(node.children).forEach(visit)
    else if (node.matches(shapes) && style.visibility === 'visible') {
      // Firefox returns an empty rect for inactive switch branches. Lines
      // may have one zero dimension, so only exclude an entirely empty box.
      const { width, height } = node.getBoundingClientRect()
      if (width || height) elements.push(node)
    }
  }
  const visibleContext = () => {
    for (let node = parent; node; node = node.parentElement) {
      if (hidden(getComputedStyle(node))) return false
    }
    return true
  }
  if (parent && !parent.closest('.wireframe') && canvas.getMode() !== 'pathedit' && visibleContext()) {
    for (const node of selection.length ? selection : parent.children) {
      if (node.parentElement !== parent) continue
      const count = elements.length
      visit(node)
      if (elements.length > count) roots.push(node)
    }
  }
  return { roots, elements, selected: selection.length > 0, zoom: canvas.getZoom() }
}

// Don't expose SVG, text, IDs, links or metadata to the model.
export function summarize ({ roots, elements }) {
  const counts = {}
  const colors = new Set()
  for (const element of elements) {
    const type = element.localName
    counts[type] = (counts[type] || 0) + 1
    for (const key of ['fill', 'stroke']) {
      const value = getDrawnStyle(element, key)
      if (colors.size < 24 && /^#[a-f0-9]{6}$/i.test(value)) colors.add(value)
    }
  }
  return { objects: roots.length, counts, colors: [...colors] }
}

// Presentation attributes lose to author styles, including rules outside
// the drawing. Collect selectors once per request. For unreadable sheets,
// conservatively prefer inline CSS rather than silently losing the edit.
function authorStyles (content) {
  const root = content.getRootNode()
  const rules = []
  function collect (list) {
    for (const rule of list) {
      if (rule.selectorText && rule.style) rules.push(rule)
      if (rule.cssRules) collect(rule.cssRules)
      if (rule.styleSheet) collect(rule.styleSheet.cssRules)
    }
  }
  try {
    for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) {
      if (!sheet.disabled) collect(sheet.cssRules)
    }
  } catch {
    return () => true
  }
  return (element, name) => rules.some(rule => {
    if (!rule.style.getPropertyValue(name) && !rule.style.getPropertyValue('all')) return false
    // matches() cannot resolve a stylesheet's namespace prefixes or a
    // nesting selector's parent. Only fall back for properties they set.
    if (rule.parentRule?.selectorText || rule.selectorText.includes('&') || rule.selectorText.includes('|')) return true
    return element.matches(rule.selectorText)
  })
}

// The individual CSS scale property also scales the translation we prepend
// to transform. A scale() inside transform leaves that translation alone.
export function hasIndividualScale (roots) {
  return roots.some(element => {
    const { scale } = getComputedStyle(element)
    return scale && scale !== 'none' && scale !== '1'
  })
}

// Work in screen coordinates to include group transforms and rotation, then
// convert each translation back into the parent's coordinate system.
function arrange (content, { roots, zoom }, { action, value }) {
  if (hasIndividualScale(roots)) return null
  const horizontal = action === 'row'
  const overridden = authorStyles(content)
  // Firefox excludes the nested SVG's viewBox from its own screen matrix.
  // The outer viewport plus editor zoom gives the same scale in both engines.
  const page = content.parentElement.getScreenCTM().scale(zoom)
  const gap = value * (horizontal ? page.a : page.d)
  const items = roots.map(element => ({ element, box: element.getBoundingClientRect() }))
  const start = horizontal ? 'left' : 'top'
  items.sort((a, b) => a.box[start] - b.box[start])
  const changes = new Map()
  if (items.length < 2) return changes
  const first = items[0].box
  let cursor = first[start]
  for (const { element, box } of items) {
    const dx = horizontal ? cursor - box.left : first.left - box.left + (first.width - box.width) / 2
    const dy = horizontal ? first.top - box.top + (first.height - box.height) / 2 : cursor - box.top
    cursor += (horizontal ? box.width : box.height) + gap
    if (Math.abs(dx) + Math.abs(dy) < 0.0001) continue
    const m = element.parentElement.getScreenCTM().inverse()
    const x = dx * m.a + dy * m.c
    const y = dx * m.b + dy * m.d
    if (!Number.isFinite(x + y)) return new Map()
    if (element.style.transform || overridden(element, 'transform')) {
      const matrix = getComputedStyle(element).transform
      const styled = element.cloneNode(false)
      const translation = 'translate(' + x + 'px, ' + y + 'px)'
      styled.style.setProperty('transform', matrix === 'none' ? translation : translation + ' ' + matrix, 'important')
      changes.set(element, { style: styled.getAttribute('style') })
      continue
    }
    const transform = 'translate(' + x + ' ' + y + ') ' + (element.getAttribute('transform') || '')
    changes.set(element, { transform: transform.trim() })
  }
  return changes
}

export function planChanges (content, scope, plan) {
  const changes = new Map()
  if (!validatePlan(plan)) return changes
  if (['row', 'column'].includes(plan[0].action)) return arrange(content, scope, plan[0])

  const overridden = authorStyles(content)
  for (const element of scope.elements) {
    const properties = new Map()
    for (const { action, target, value, from } of plan) {
      if (target === 'shapes' ? element.matches('text') : target !== 'all' && element.localName !== target) continue
      if (action === 'fill' && element.matches('line')) continue
      if (action === 'text-scale') {
        if (!element.matches('text')) continue
        const size = parseFloat(getComputedStyle(element).fontSize) * value / 100
        if (size > 0 && Number.isFinite(size)) properties.set('font-size', String(size))
      } else if (action === 'fill' || action === 'stroke') {
        if (from && getDrawnStyle(element, action) !== normalize(from)) continue
        properties.set(action, normalize(value))
      } else {
        properties.set(action, String(action === 'opacity' ? value / 100 : value))
      }
    }
    const attrs = {}
    let styled
    for (const [name, value] of properties) {
      if (getDrawnStyle(element, name) === value) continue
      const stylesheet = overridden(element, name)
      if (stylesheet || element.style.getPropertyValue(name)) {
        styled ??= element.cloneNode(false)
        const unit = ['font-size', 'stroke-width'].includes(name) ? 'px' : ''
        styled.style.setProperty(name, value + unit, stylesheet ? 'important' : element.style.getPropertyPriority(name))
        attrs.style = styled.getAttribute('style')
      } else {
        attrs[name] = value
      }
    }
    if (Object.keys(attrs).length) changes.set(element, attrs)
  }
  return changes
}

function write (element, attrs) {
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value)
}

// Only the detached copy is modified. Render as an image so imported markup
// cannot become an active part of the dialog or collide with editor IDs.
export function previewImage (content, changes) {
  const copy = content.cloneNode(true)
  const nodes = content.querySelectorAll('*')
  const copies = copy.querySelectorAll('*')
  nodes.forEach((node, i) => {
    if (changes.has(node)) write(copies[i], changes.get(node))
  })
  copy.removeAttribute('x')
  copy.removeAttribute('y')
  const xml = new XMLSerializer().serializeToString(copy)
  return URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
}

export function applyChanges (canvas, changes, title) {
  if (!changes.size) return
  const { BatchCommand, ChangeElementCommand } = canvas.history
  const batch = new BatchCommand(title)
  batch.notifySubcommands = false
  const selection = canvas.getSelectedElements().filter(Boolean)
  canvas.clearSelection()
  for (const [element, attrs] of changes) {
    const before = Object.fromEntries(Object.keys(attrs).map(name => [name, element.getAttribute(name)]))
    write(element, attrs)
    batch.addSubCommand(new ChangeElementCommand(element, before))
  }
  canvas.addCommandToHistory(batch)
  if (selection.length) canvas.selectOnly(selection, true)
  canvas.call('changed', [...changes.keys()])
}
