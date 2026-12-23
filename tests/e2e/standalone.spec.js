import { test, expect } from './fixtures.js'

test.beforeEach(async ({ page }) => {
  await page.route('**/standalone.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><div id="drawing"></div>'
  }))
  await page.route('**/svgcanvas.js', route => route.fulfill({
    contentType: 'text/javascript',
    path: 'packages/svgcanvas/dist/svgcanvas.js'
  }))
  await page.goto('/standalone.html')
})

test('a standalone canvas can edit, undo, redo and save without an editor configuration', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'))
    const loaded = canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
      <rect id="target" width="30" height="30" fill="red"/>
      <rect id="other" x="40" width="30" height="30" fill="blue"/>
    </svg>`)
    const read = () => {
      const doc = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
      return ['target', 'other'].map(id => doc.getElementById(id).getAttribute('fill'))
    }
    canvas.selectOnly([canvas.getSvgContent().getElementById('target')])
    canvas.changeSelectedAttribute('fill', 'green')
    const changed = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return { loaded, changed, undone, redone: read() }
  })
  expect(result).toEqual({
    loaded: true, changed: ['green', 'blue'], undone: ['red', 'blue'], redone: ['green', 'blue']
  })
})

test('standalone defaults survive omitted and undefined options', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'), {
      gridSnapping: true,
      initFill: { color: undefined, opacity: 0 },
      text: { font_size: undefined }
    })
    const image = new Image()
    image.src = canvas.getLastGoodImgUrl()
    await image.decode()
    const cursor = canvas.getSvgRoot().querySelector('#selectorGrip_rotate').style.cursor
    return [canvas.getSnappingStep(), image.naturalWidth, cursor, canvas.getColor('fill'),
      canvas.getStyle().fill_opacity, canvas.getCurConfig().text.font_size]
  })
  expect(result).toEqual([10, 64, 'crosshair', '#FF0000', 0, 24])
})

test('partial paint settings override only the supplied values', async ({ page }) => {
  const style = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'), {
      initFill: { opacity: 0 }, initStroke: { color: '008800' }, initOpacity: 0
    })
    return [canvas.getColor('fill'), canvas.getColor('stroke'), canvas.getStrokeWidth(),
      canvas.getOpacity(), canvas.getStyle().fill_opacity, canvas.getStyle().stroke_opacity]
  })
  expect(style).toEqual(['#FF0000', '#008800', 5, 0, 0, 1])
})
