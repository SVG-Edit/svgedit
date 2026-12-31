import svgpath from 'svgpath'

// Compare in drawing coordinates, independent of layer transforms, direction and zoom.
const pointKey = ({ x, y }) => [x, y].map(n => Math.round(n * 1e6)).join(',')

export const checkContours = (data, matrix, seen, report) => {
  let path
  try {
    path = svgpath(data)
    if (!path.err) path.abs()
  } catch {
    report('invalid')
    return false
  }
  if (path.err || !path.segments.length) {
    report('invalid')
    return false
  }
  const project = (x, y) => matrix.transformPoint({ x, y })
  let start
  let end
  const finish = () => {
    if (end && pointKey(start) !== pointKey(end)) report('open', [start, end])
    end = null
  }
  path.iterate(([command, ...args], index, x, y) => {
    if (command === 'M') {
      finish()
      start = project(...args)
      return
    }
    const from = project(x, y)
    const close = command === 'Z'
    if (!end && !close) start = from
    if (command === 'H') end = project(args[0], y)
    else if (command === 'V') end = project(x, args[0])
    else end = close ? start : project(...args.slice(-2))

    if (['L', 'H', 'V', 'Z'].includes(command)) {
      const a = pointKey(from)
      const b = pointKey(end)
      if (a !== b) {
        const key = [a, b].sort().join('/')
        if (seen.has(key)) report('duplicate', [from, end])
        seen.add(key)
      }
    }
    if (close) finish()
  })
  finish()
  return true
}

const length = value => value.baseVal.value

function outline (shape, style) {
  switch (shape.localName) {
    case 'path': {
      // CSS can replace the presentation attribute, including with d: none.
      const data = style.getPropertyValue('d')
      if (data === 'none') return null
      const raw = shape.getAttribute('d') || ''
      if (!data.startsWith('path("')) return raw
      // Browsers serialize only the valid prefix of a malformed path.
      // Keep reporting the error instead of offering a partial cut.
      const rendered = data.slice(6, -2)
      if (raw) {
        const original = svgpath(raw)
        if (original.err && original.toString() === svgpath(rendered).toString()) return ''
      }
      return rendered
    }
    case 'line': return `M${length(shape.x1)} ${length(shape.y1)}L${length(shape.x2)} ${length(shape.y2)}`
    case 'polygon':
    case 'polyline': {
      const points = Array.from(shape.points, p => `${p.x} ${p.y}`)
      if (points.length < 2) return ''
      return 'M' + points.join('L') + (shape.localName === 'polygon' ? 'Z' : '')
    }
    case 'rect': {
      const x = length(shape.x)
      const y = length(shape.y)
      const w = length(shape.width)
      const h = length(shape.height)
      if (w <= 0 || h <= 0) return ''
      const rx = Math.min(w / 2, length(shape.hasAttribute('rx') ? shape.rx : shape.ry))
      const ry = Math.min(h / 2, length(shape.hasAttribute('ry') ? shape.ry : shape.rx))
      if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`
      const arc = `a${rx} ${ry} 0 0 1`
      return `M${x + rx} ${y}h${w - 2 * rx}${arc} ${rx} ${ry}v${h - 2 * ry}${arc} ${-rx} ${ry}h${2 * rx - w}${arc} ${-rx} ${-ry}v${2 * ry - h}${arc} ${rx} ${-ry}Z`
    }
    case 'circle':
    case 'ellipse': {
      // The local bounding box includes CSS geometry overrides, but excludes
      // the transforms applied separately to the preview path.
      const { x, y, width, height } = shape.getBBox()
      if (width <= 0 || height <= 0) return ''
      const arc = `a${width / 2} ${height / 2} 0 1 0`
      return `M${x} ${y + height / 2}${arc} ${width} 0${arc} ${-width} 0Z`
    }
  }
}

// Compose ordinary 2D transforms in drawing units. Going through the screen
// matrix loses precision at fractional zoom, even for integer translations.
function individualTransform (style) {
  const matrix = new DOMMatrix()
  if (style.translate && style.translate !== 'none') {
    const values = style.translate.split(' ')
    if (values.length > 2 || !values.every(value => value.endsWith('px'))) return null
    matrix.translateSelf(...values.map(parseFloat))
  }
  if (style.rotate && style.rotate !== 'none') {
    if (!/^[^ ]+deg$/.test(style.rotate)) return null
    matrix.rotateSelf(parseFloat(style.rotate))
  }
  if (style.scale && style.scale !== 'none') {
    const values = style.scale.split(' ').map(Number)
    if (values.length > 2 || !values.every(Number.isFinite)) return null
    matrix.scaleSelf(...values)
  }
  return matrix
}

function localTransform (element, style, individual) {
  let [x, y] = style.transformOrigin.split(' ').map(parseFloat)
  const useStroke = style.transformBox === 'stroke-box' || style.transformBox === 'border-box'
  if (element.getBBox && (useStroke || style.transformBox === 'fill-box' || style.transformBox === 'content-box')) {
    // The computed origin is relative to the reference box. Some browsers
    // ignore getBBox options, so check whether the stroke option was read.
    let supportsStroke = false
    const box = useStroke
      ? element.getBBox({
        get stroke () {
          supportsStroke = true
          return true
        }
      })
      : element.getBBox()
    if (useStroke && !supportsStroke) {
      // Isolate the browser's local transform without applying the editor zoom twice.
      const parent = element.parentElement?.getCTM?.()
      const current = element.getCTM()
      if (parent && current) return DOMMatrix.fromMatrix(parent).invertSelf().multiplySelf(current)
    }
    x += box.x
    y += box.y
  }
  const matrix = new DOMMatrix().translateSelf(x, y)
  if (individual) matrix.multiplySelf(individual)
  if (style.transform !== 'none') matrix.multiplySelf(new DOMMatrix(style.transform))
  return matrix.translateSelf(-x, -y)
}

const ignored = new Set(['title', 'desc', 'metadata', 'defs', 'style', 'symbol', 'clipPath', 'mask', 'pattern', 'marker', 'linearGradient', 'radialGradient', 'filter'])

export function inspectLayers (layers, canvas) {
  const paths = []
  const warnings = []
  const seen = new Set()
  let screenToPage
  // Compose SVG transforms without consolidating the live transform lists.
  // Nested SVG viewports can include the editor's pan offset in Firefox.
  const stack = []
  const visit = (element, layer, parent) => {
    if (ignored.has(element.localName)) return
    const style = getComputedStyle(element)
    if (style.display === 'none') return
    const label = layer + ' / ' + (element.id || element.localName)
    const report = (kind, points = []) => warnings.push({ kind, label, points, element })
    if (style.clipPath !== 'none' || style.maskImage !== 'none' || style.filter !== 'none') report('effects')
    for (const name of ['opacity', 'stroke-width', 'stroke-opacity']) {
      const raw = element.getAttribute(name)
      if (raw && /NaN|Infinity/i.test(raw)) report('invalid')
    }
    let matrix = parent
    const individual = [style.translate, style.rotate, style.scale].some(value => value && value !== 'none')
      ? individualTransform(style)
      : undefined
    if (individual === null) {
      // Leave more complex values such as percentage translations to the browser.
      const screen = element.getScreenCTM?.()
      if (!screen) return report('unsupported')
      if (!screenToPage) {
        const root = canvas.getSvgRoot().getScreenCTM()
        if (!root) return report('invalid')
        const offset = canvas.getOffset()
        const origin = canvas.getPageOrigin()
        screenToPage = DOMMatrix.fromMatrix(root).translate(offset.x, offset.y)
          .scale(canvas.getZoom()).translate(-origin.x, -origin.y).inverse()
      }
      matrix = screenToPage.multiply(screen)
    } else if (individual || style.transform !== 'none') matrix = parent.multiply(localTransform(element, style, individual))
    if (['g', 'a'].includes(element.localName)) {
      for (const child of Array.from(element.children).reverse()) stack.push([child, layer, matrix])
      return
    }
    if (style.visibility !== 'visible') return
    const data = outline(element, style)
    if (data === null) return
    if (data === undefined) return report('unsupported')
    const { a, b, c, d, e, f } = matrix
    if (!data || ![a, b, c, d, e, f].every(Number.isFinite) || matrix.a * matrix.d === matrix.b * matrix.c) return report('invalid')
    if (!checkContours(data, matrix, seen, report)) return
    paths.push({ element, matrix, data })
  }
  for (const [name, group] of layers) {
    stack.push([group, name, new DOMMatrix()])
    while (stack.length) visit(...stack.pop())
  }
  return { paths, warnings }
}
