import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('saving SVG data attributes', function () {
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
            data-hex="0x10" data-scientific="1e2" data-empty="" data-note="&lt;&amp;&quot;"/>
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
})
