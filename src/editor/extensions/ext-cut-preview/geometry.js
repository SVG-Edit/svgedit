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

function outline (shape) {
  switch (shape.localName) {
    case 'path': return shape.getAttribute('d') || ''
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
      const rx = length(shape.r || shape.rx)
      const ry = length(shape.r || shape.ry)
      if (rx <= 0 || ry <= 0) return ''
      return `M${length(shape.cx) - rx} ${length(shape.cy)}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`
    }
  }
}

function localTransform (element, style) {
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
  return new DOMMatrix().translateSelf(x, y).multiplySelf(new DOMMatrix(style.transform)).translateSelf(-x, -y)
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
    if ([style.translate, style.rotate, style.scale].some(value => value && value !== 'none')) {
      // The transform property omits individual CSS transforms. The screen
      // matrix includes them and all ancestors, so map it directly to the page.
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
    } else if (style.transform !== 'none') matrix = parent.multiply(localTransform(element, style))
    if (['g', 'a'].includes(element.localName)) {
      for (const child of Array.from(element.children).reverse()) stack.push([child, layer, matrix])
      return
    }
    if (style.visibility !== 'visible') return
    const data = outline(element)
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
