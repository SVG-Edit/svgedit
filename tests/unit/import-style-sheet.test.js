import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

// Importing gives every element a new id. A style sheet in the file refers to
// them too: Illustrator and others write `.cls-1{fill:url(#linear-gradient)}`.
describe('importing an SVG with a style sheet', function () {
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

  const importWithStyle = css => {
    svgCanvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <style>${css}</style>
      <linearGradient id="linear-gradient"><stop offset="0" stop-color="#f00"/></linearGradient>
      <circle id="dot" class="cls-1" r="9"/>
      <rect id="fff" class="fff" width="9" height="9"/>
      <ellipse id="a:b.ü" rx="9" ry="5"/>
    </svg>`)
    const symbol = svgCanvas.getSvgContent().querySelector('symbol')
    return {
      css: symbol.querySelector('style').textContent,
      gradient: symbol.querySelector('linearGradient').id,
      dot: symbol.querySelector('circle').id,
      square: symbol.querySelector('rect').id,
      oval: symbol.querySelector('ellipse').id
    }
  }

  it.each([
    ['fill:url(#linear-gradient)', id => `fill:url(#${id})`],
    ["fill:url('#linear-gradient') #000", id => `fill:url('#${id}') #000`],
    ['fill: URL( "#linear-gradient" )', id => `fill: URL( "#${id}" )`]
  ])('updates the reference in %s', function (declaration, expected) {
    const { css, gradient } = importWithStyle(`.cls-1{${declaration}}`)
    expect(gradient).not.toBe('linear-gradient')
    expect(css).toBe(`.cls-1{${expected(gradient)}}`)
  })

  it('keeps the remapped root ID on the symbol and leaves nested SVG selectors alone', () => {
    svgCanvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" id="logo" class="badge" width="100" height="100">
      <style>s|svg:is(.badge, .other):not(.hidden)#logo svg#inner, svg.badge#logo svg#inner { fill: red }</style>
      <svg id="inner"><rect width="40" height="40"/></svg>
    </svg>`)
    const symbol = svgCanvas.getSvgContent().querySelector('symbol')
    const inner = symbol.querySelector('svg')
    expect(symbol.id).not.toBe('logo')
    expect(symbol.querySelector('style').textContent).toBe(`s|symbol:is(.badge, .other):not(.hidden)#${symbol.id} svg#${inner.id}, symbol.badge#${symbol.id} svg#${inner.id} { fill: red }`)
  })

  it('updates ids in selectors', function () {
    const { css, dot, square } = importWithStyle('g > #dot.cls-1, #fff { stroke: red } @media print { #dot { fill: none } }')
    expect(css).toBe(`g > #${dot}.cls-1, #${square} { stroke: red } @media print { #${dot} { fill: none } }`)
  })

  it('updates ids with punctuation', function () {
    const { css, oval } = importWithStyle('#a\\:b\\.ü{mask:url(#a:b.ü)}#a{mask:url("#a:b")}')
    expect(css).toBe(`#${oval}{mask:url(#${oval})}#a{mask:url("#a:b")}`)
  })

  it('tells a color in front of a nested rule from a selector', function () {
    const { css, square } = importWithStyle('.a{fill:#fff;#fff{stroke:#fff}}@media (color) and #fff{.a{fill:#fff}}')
    expect(css).toBe(`.a{fill:#fff;#${square}{stroke:#fff}}@media (color) and #fff{.a{fill:#fff}}`)
  })

  it('leaves quoted text in a selector alone', function () {
    const { css, dot } = importWithStyle('[data-a="#dot"] #dot, [data-b=\'#fff\']{fill:red}')
    expect(css).toBe(`[data-a="#dot"] #${dot}, [data-b='#fff']{fill:red}`)
  })

  it('copes with a very long selector', function () {
    const start = performance.now()
    importWithStyle('#dot '.repeat(50000))
    importWithStyle(`${'#dot '.repeat(50000)}{}`)
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it('leaves colors, classes and unknown ids alone', function () {
    const style = '.fff{fill:#fff;stroke:#dot}.cls-1{filter:url(#missing);cursor:url(image.svg#dot)}#other{fill:#FFF}'
    expect(importWithStyle(style).css).toBe(style)
  })
})
