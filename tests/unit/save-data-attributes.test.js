import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('saving SVG attributes', function () {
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

  it('keeps whitespace in the root viewBox with dynamic output', () => {
    svgCanvas.setConfig({ dynamicOutput: true })
    const viewBox = '0\t0\n640\r480'
    svgCanvas.getSvgContent().setAttribute('viewBox', viewBox)
    const saved = new DOMParser().parseFromString(svgCanvas.getSvgString(), 'image/svg+xml')
    expect(saved.documentElement.getAttribute('viewBox')).toBe(viewBox)
  })

  it('looks up the unescaped image URL only when embedding', function () {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <image width="10" height="10" href="photo.png?size=10&amp;scale=2"/>
    </svg>`)
    const url = 'photo.png?size=10&scale=2'
    const embedded = 'data:image/png;base64,AAAA'
    const savedLink = mode => {
      svgCanvas.setSvgOption('images', mode)
      svgCanvas.setSvgOption('apply', true)
      const saved = new DOMParser().parseFromString(svgCanvas.svgCanvasToString(), 'image/svg+xml')
      return svgCanvas.getHref(saved.querySelector('image'))
    }
    expect(savedLink('embed')).toBe(url)
    svgCanvas.setEncodableImages(url, embedded)
    expect(savedLink('embed')).toBe(embedded)
    expect(savedLink('ref')).toBe(url)
    expect(svgCanvas.getHref(svgCanvas.getSvgContent().querySelector('image'))).toBe(url)
  })

  it('keeps relative image URLs distinct from built-in property names', function () {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <image width="10" height="10" href="constructor"/>
    </svg>`)
    svgCanvas.setSvgOption('images', 'embed')
    svgCanvas.setSvgOption('apply', true)
    expect(svgCanvas.svgCanvasToString()).toContain('href="constructor"')
  })

  it('drops image data when clearing a drawing even though the SVG element is reused', function () {
    const url = 'tile.svg'
    svgCanvas.setEncodableImages(url, 'data:image/png;base64,AAAA')
    svgCanvas.clear()
    expect(svgCanvas.getEncodableImages(url)).toBeUndefined()
  })

  it('keeps inherited dashes and the path length while rounding coordinates', () => {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g id="outline" stroke="black" stroke-dasharray="0.025" stroke-dashoffset="0.004">
        <rect id="box" x="22.222" width="50" height="50" pathLength="0.125"/>
      </g>
    </svg>`)
    svgCanvas.setSvgOption('round_digits', 2)
    const saved = new DOMParser().parseFromString(svgCanvas.getSvgString(), 'image/svg+xml')
    const outline = saved.getElementById('outline')
    expect(outline.getAttribute('stroke-dasharray')).toBe('0.025')
    expect(outline.getAttribute('stroke-dashoffset')).toBe('0.004')
    const box = saved.getElementById('box')
    expect(box.getAttribute('pathLength')).toBe('0.125')
    expect(box.getAttribute('x')).toBe('22.22')
  })

  it.each([
    ['px', 2, '22.22'],
    ['cm', 4, '22.2222'],
    ['px', 0, '22']
  ])('preserves data-* values with base unit %s and precision %i', function (unit, digits, x) {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer"><title>Layer 1</title>
        <g data-code="000123">
          <rect id="shape" x="22.222222" width="50" height="50" opacity="0.004"
            data-calibration="1.23456789" data-unit="02.340000${unit}"
            data-hex="0x10" data-scientific="1e2" data-empty="" data-table="a&#9;b&#13;&#10;c" data-note="&lt;&amp;&quot;"/>
        </g>
      </g>
    </svg>`)
    svgCanvas.getCurConfig().baseUnit = unit
    svgCanvas.setSvgOption('round_digits', digits)
    const values = {
      'data-calibration': '1.23456789',
      'data-unit': `02.340000${unit}`,
      'data-hex': '0x10',
      'data-scientific': '1e2',
      'data-empty': '',
      'data-table': 'a\tb\r\nc',
      'data-note': '<&"'
    }

    const shape = svgCanvas.getElement('shape')
    expect(shape.parentNode.getAttribute('data-code')).toBe('000123')
    for (const [name, value] of Object.entries(values)) {
      expect(shape.getAttribute(name)).toBe(value)
    }

    const saved = svgCanvas.getSvgString()
    const parsed = new DOMParser().parseFromString(saved, 'image/svg+xml')
    const savedShape = parsed.getElementById('shape')
    expect(savedShape.parentNode.getAttribute('data-code')).toBe('000123')
    for (const [name, value] of Object.entries(values)) {
      expect(savedShape.getAttribute(name)).toBe(value)
    }
    expect(savedShape.getAttribute('x')).toBe(x)
    expect(savedShape.getAttribute('opacity')).toBe('0.004')
  })

  it('rounds coordinates but not names, links or filter inputs', function () {
    svgCanvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs>
        <symbol id="icon" aria-labelledby="007"><title id="007">Green</title><circle r="2"/></symbol>
        <filter id="02.30px">
          <feFlood result="04"/>
          <feBlend in="04" in2="SourceGraphic" result="1e2"/>
          <feBlend in="04" in2="1e2"/>
        </filter>
      </defs>
      <use href="#icon"/>
      <a href="0007"><rect id="001" class="0x10" x="12.75" width="50" height="50" filter="url(#02.30px)"/></a>
    </svg>`)
    // Extensions can add targets to the live drawing after import.
    const link = svgCanvas.getElement('001').parentNode
    link.setAttribute('target', '0002')
    const view = document.createElementNS('http://www.w3.org/2000/svg', 'view')
    view.setAttribute('viewTarget', '001')
    svgCanvas.getSvgContent().append(view)

    svgCanvas.getCurConfig().baseUnit = 'px'
    svgCanvas.setSvgOption('round_digits', 0)
    const saved = new DOMParser().parseFromString(svgCanvas.getSvgString(), 'image/svg+xml')
    const rect = saved.querySelector('rect')
    expect(rect.id).toBe('001')
    expect(rect.getAttribute('class')).toBe('0x10')
    expect(rect.getAttribute('x')).toBe('13')
    expect(rect.parentNode.getAttribute('href')).toBe('0007')
    expect(rect.parentNode.getAttribute('target')).toBe('0002')
    expect(saved.querySelector('view').getAttribute('viewTarget')).toBe('001')
    expect(saved.querySelector('symbol').getAttribute('aria-labelledby')).toBe('007')
    expect(saved.querySelector('filter').id).toBe('02.30px')
    expect(saved.querySelector('feFlood').getAttribute('result')).toBe('04')
    const blends = saved.querySelectorAll('feBlend')
    expect(blends[0].getAttribute('in')).toBe('04')
    expect(blends[0].getAttribute('result')).toBe('1e2')
    expect(blends[1].getAttribute('in2')).toBe('1e2')
  })
})
