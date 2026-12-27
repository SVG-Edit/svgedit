import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'

describe('local paint references', () => {
  let canvas, root, gradient, rect

  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    canvas = new SvgCanvas(document.getElementById('svgcanvas'))
    root = canvas.getSvgContent()
    root.innerHTML = `<defs>
      <linearGradient id="ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="80" y2="0"/>
    </defs>
    <g><rect width="80" height="40" fill='url( "#ink" ) red' stroke="url( #ink ) none"/></g>`
    gradient = root.querySelector('linearGradient')
    rect = root.querySelector('rect')
    rect.getBBox = () => ({ x: 0, y: 0, width: 80, height: 40 })
  })

  afterEach(() => { document.body.textContent = '' })

  it('retains the fallback when assigning new IDs during import', () => {
    canvas.uniquifyElems(root)
    expect(gradient.id).not.toBe('ink')
    expect(rect.getAttribute('fill')).toBe(`url( "#${gradient.id}" ) red`)
    expect(rect.getAttribute('stroke')).toBe(`url( #${gradient.id} ) none`)
  })

  it('normalizes an unshared paint on open without dropping its fallback', () => {
    canvas.convertGradients(root)
    expect(gradient.getAttribute('gradientUnits')).not.toBe('userSpaceOnUse')
    expect(gradient.getAttribute('x2')).toBe('1')
    expect(rect.getAttribute('fill')).toBe('url( "#ink" ) red')
  })

  it('converts a spaced URL and keeps its fallback when unlinking', () => {
    canvas.convertGradients(root, root)
    const derived = root.querySelector('linearGradient[href="#ink"]')
    expect(derived).toBeTruthy()
    expect(rect.getAttribute('fill')).toBe(`url( "#${derived.id}" ) red`)
    expect(rect.getAttribute('stroke')).toBe(`url( #${derived.id} ) none`)
  })

  it('keeps a nonbreaking space in the fragment when selecting the gradient to unlink', () => {
    gradient.after(gradient.cloneNode())
    const nbspGradient = gradient.nextElementSibling
    nbspGradient.id = 'ink\u00a0'
    rect.setAttribute('fill', 'url(\t#ink\u00a0 \n) red')
    rect.removeAttribute('stroke')

    canvas.convertGradients(root, root)

    const derived = Array.from(root.querySelectorAll('linearGradient'))
      .find(candidate => candidate.getAttribute('href') === '#ink\u00a0')
    expect(derived).toBeTruthy()
    expect(root.querySelector('linearGradient[href="#ink"]')).toBeNull()
    expect(rect.getAttribute('fill')).toBe(`url(\t#${derived.id} \n) red`)
  })

  it('propagates the entire inherited paint only to shapes without overrides', () => {
    const group = rect.parentNode
    group.setAttribute('fill', rect.getAttribute('fill'))
    rect.removeAttribute('fill')
    rect.removeAttribute('stroke')
    const other = group.appendChild(rect.cloneNode())
    other.setAttribute('fill', 'green')
    canvas.convertGradients(root, group)
    const derived = root.querySelector('linearGradient[href="#ink"]')
    expect(derived).toBeTruthy()
    expect(rect.getAttribute('fill')).toBe(`url( "#${derived.id}" ) red`)
    expect(other.getAttribute('fill')).toBe('green')
  })
})
