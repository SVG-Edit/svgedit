import SvgCanvas from '../../packages/svgcanvas/svgcanvas.js'
import { sanitizeSvg } from '../../packages/svgcanvas/core/sanitize.js'

describe('old drawings with invalid opacity', () => {
  let canvas

  beforeEach(() => {
    document.body.innerHTML = '<div id="svg_editor"><div id="workarea"><div id="svgcanvas"></div></div><div id="tools_left"></div></div>'
    canvas = new SvgCanvas(document.getElementById('svgcanvas'))
  })

  it.each(['open', 'import'])('repairs legacy opacity when reading and serializing (%s)', mode => {
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><path opacity="NaN" data-note="legacy" fill="none" stroke="black" d="M 8 45 L 110 45"/><ellipse cx="40" cy="40" rx="8" ry="4" style="opacity:NaN"/><rect width="8" height="8" opacity="0"/><circle cx="18" cy="26" r="6" opacity="0.375"/><circle data-note="inline-fallback" cx="22" cy="33" r="3" style="opacity:0.25; opacity:NaN"/><circle data-note="style-first" cx="30" cy="40" r="3" style="opacity:0.5" opacity="NaN"/><circle data-note="attribute-first" cx="40" cy="50" r="3" opacity="NaN" style="opacity:0.75"/></svg>'
    if (mode === 'open') expect(canvas.setSvgString(drawing, { resetDocument: true })).toBe(true)
    else expect(canvas.importSvgString(drawing, false, false, false)).not.toBeNull()
    const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
    expect(saved.querySelector('[data-note="legacy"]').getAttribute('opacity')).toBeNull()
    expect(saved.querySelector('ellipse').getAttribute('opacity')).toBeNull()
    expect(saved.querySelector('rect[opacity]').getAttribute('opacity')).toBe('0')
    expect(saved.querySelector('circle').getAttribute('opacity')).toBe('0.375')
    expect(saved.querySelector('[data-note="inline-fallback"]').getAttribute('opacity')).toBe('0.25')
    expect(saved.querySelector('[data-note="style-first"]').getAttribute('opacity')).toBe('0.5')
    expect(saved.querySelector('[data-note="attribute-first"]').getAttribute('opacity')).toBe('0.75')
  })

  it.each(['open', 'import'])('removes NaN opacity from embedded CSS when reading and serializing (%s)', mode => {
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100">
      <style>.legacy{opacity:.4;opacity:NaN;fill:blue}@media print{.legacy{stroke:red;OPACITY:NaN !important}}</style>
      <rect class="legacy" width="8" height="8"/>
    </svg>`
    if (mode === 'open') expect(canvas.setSvgString(drawing, { resetDocument: true })).toBe(true)
    else expect(canvas.importSvgString(drawing, false, false, false)).not.toBeNull()
    const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
    expect(saved.querySelector('style').textContent).toBe('.legacy{opacity:.4;fill:blue}@media print{.legacy{stroke:red;}}')
  })

  it('preserves CSS comments, custom values and quoted text when removing NaN opacity', () => {
    const unaffected = String.raw`/* {opacity:NaN;} */[data-note="{opacity:NaN;}"]{content:"{opacity:NaN;}";--sample:{opacity:NaN;};--sample\:custom:{opacity:NaN;};fill-opacity:NaN;}`
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg">
      <style>${unaffected}@supports (opacity:NaN){.legacy{/* old */ opacity: /* invalid */ NaN ;opacity:.6}}</style>
    </svg>`
    const svg = new DOMParser().parseFromString(drawing, 'image/svg+xml').documentElement
    sanitizeSvg(svg)
    expect(svg.querySelector('style').textContent).toBe(`${unaffected}@supports (opacity:NaN){.legacy{/* old */ opacity:.6}}`)
  })
})
