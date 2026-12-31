import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

// Saving removes gradients, filters, markers and symbols that nothing uses. A
// style sheet counts as a use: Illustrator and others write `.cls-1{fill:url(#id)}`.
describe('references from style sheets', function () {
  let svgCanvas

  beforeEach(() => {
    document.body.innerHTML = `<div id="svg_editor">
      <div id="workarea"><div id="svgcanvas" style="visibility: hidden"></div></div>
      <div id="tools_left"></div>
    </div>`
    svgCanvas = new SvgCanvas(
      document.getElementById('svgcanvas'), {
        canvas_expansion: 3,
        dimensions: [640, 480],
        initFill: { color: 'FF0000', opacity: 1 },
        initStroke: { width: 5, color: '000000', opacity: 1 },
        initOpacity: 1,
        imgPath: '../editor/images',
        langPath: 'locale/',
        extPath: 'extensions/',
        extensions: [],
        initTool: 'select',
        wireframe: false
      }
    )
  })

  const definitions = `<linearGradient id="linear-gradient"><stop offset="0" stop-color="#f00"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="2"/></filter>
    <marker id="arrow"><path d="M0 0L5 5"/></marker>`
  const save = (css, shape = '<path class="cls-1" d="M10 10H90V90z"/>') => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs><style>${css}</style>${definitions}</defs>${shape}</svg>`)
    return svgCanvas.getSvgString()
  }

  it.each([
    ['url(#linear-gradient)'],
    ["url('#linear-gradient')"],
    ['url( "#linear-gradient" )'],
    ['URL(#linear-gradient) #000']
  ])('keeps a gradient written as %s', function (value) {
    const saved = save(`.cls-1{fill:${value};}`)
    expect(saved).toContain('id="linear-gradient"')
    expect(saved).not.toContain('id="blur"')
  })

  it('keeps every definition that one style sheet uses', function () {
    const saved = save('.a{fill:url(#linear-gradient);filter:url(#blur)}.b{marker-end:url(#arrow)}')
    expect(saved).toContain('id="linear-gradient"')
    expect(saved).toContain('id="blur"')
    expect(saved).toContain('id="arrow"')
  })

  it('keeps a quoted paint ID intact and ignores comments and strings', function () {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs>
        <linearGradient id="ink(1)"/><linearGradient id="ink(1"/>
        <filter id="unused"/><marker id="arrow"/>
      </defs>
      <style>/* filter:url(#unused) */ .a{fill:url( '#ink(1)' ) red; --label:"url(#arrow)"}</style>
      <rect class="a" width="50" height="50"/>
    </svg>`)
    const saved = svgCanvas.getSvgString()
    expect(saved).toContain('id="ink(1)"')
    expect(saved).not.toContain('id="ink(1"')
    expect(saved).not.toContain('id="unused"')
    expect(saved).not.toContain('id="arrow"')
  })

  it('keeps escaped gradient references on save and remaps them on import', function () {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs><linearGradient id="ink(1)"/></defs>
      <style>.a{fill:url(#ink\\(1\\));stroke:url("#ink\\28 1\\29")}</style>
      <rect class="a" width="50" height="50"/>
    </svg>`
    svgCanvas.setSvgString(source)
    expect(svgCanvas.getSvgString()).toContain('id="ink(1)"')

    svgCanvas.importSvgString(source)
    const symbol = svgCanvas.getSvgContent().querySelector('symbol')
    const id = symbol.querySelector('linearGradient').id
    expect(id).not.toBe('ink(1)')
    expect(symbol.querySelector('style').textContent).toBe(`.a{fill:url(#${id});stroke:url("#${id}")}`)
  })

  it('renames every local reference in a filter list, including repeats', function () {
    const root = svgCanvas.getSvgContent()
    root.innerHTML = `<rect filter="url(#right) url( '#down(2)' ) url(#right)"/>
      <defs><filter id="right"/><filter id="down(2)"/></defs>`
    svgCanvas.uniquifyElems(root)
    const [right, down] = root.querySelectorAll('filter')
    expect(right.id).not.toBe('right')
    expect(down.id).not.toBe('down(2)')
    const rect = root.querySelector('rect')
    expect(rect.getAttribute('filter')).toBe(`url(#${right.id}) url( '#${down.id}' ) url(#${right.id})`)
    expect(svgCanvas.removeUnusedDefElems()).toBe(0)
  })

  it('keeps a filter that a style sheet in <foreignObject> uses', function () {
    const saved = save('', `<foreignObject width="50" height="50">
      <style xmlns="http://www.w3.org/1999/xhtml">p{filter:url(#blur)}</style></foreignObject>`)
    expect(saved).toContain('id="blur"')
    expect(saved).not.toContain('linearGradient')
  })

  it.each(['filter="url(#blur)"', 'style="filter:url(#blur)"'])('keeps a filter that only the root refers to with %s', function (attribute) {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" ${attribute}>
      <defs>${definitions}</defs><path d="M10 10H90V90z"/></svg>`)
    const saved = svgCanvas.getSvgString()
    expect(saved).toContain('id="blur"')
    expect(saved).not.toContain('linearGradient')
  })

  it('copes with a style sheet full of unfinished references', function () {
    const start = performance.now()
    expect(save('url(#'.repeat(50000))).not.toContain('linearGradient')
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it('still removes definitions that nothing uses', function () {
    const saved = save('.cls-1{fill:#0f0;background:url(image.png#blur)}')
    expect(saved).not.toContain('linearGradient')
    expect(saved).not.toContain('filter')
    expect(saved).not.toContain('marker')
  })
})
