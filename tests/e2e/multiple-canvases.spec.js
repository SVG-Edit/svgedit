import { test, expect } from './fixtures.js'

test('two canvases keep their own size, background and update callbacks', async ({ page }) => {
  await page.route('**/canvas-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><div id="a"></div><div id="b"></div>'
  }))
  await page.route('**/svgcanvas.js', route => route.fulfill({
    contentType: 'text/javascript',
    path: 'packages/svgcanvas/dist/svgcanvas.js'
  }))
  await page.goto('/canvas-test.html')
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const updates = []
    const make = (id, dimensions) => {
      const canvas = new SvgCanvas(document.getElementById(id), {
        dimensions,
        baseUnit: 'px',
        initOpacity: 1,
        initFill: { color: 'ffffff', opacity: 1 },
        initStroke: { color: '000000', width: 1, opacity: 1 }
      })
      canvas.getExtensions().probe = { canvasUpdated: () => updates.push(id) }
      return canvas
    }
    const a = make('a', [160, 100])
    const b = make('b', [90, 60])
    const background = canvas => canvas.getSvgRoot().querySelector(':scope > #canvasBackground')
    const read = canvas => {
      const root = canvas.getSvgRoot()
      const content = canvas.getSvgContent()
      const viewBox = content.viewBox.baseVal
      const matrix = root.querySelector(':scope > #selectorParentGroup').getCTM()
      const bg = background(canvas)
      const box = el => ['x', 'y', 'width', 'height'].map(key => Number(el.getAttribute(key)))
      return {
        size: [root.width.baseVal.value, root.height.baseVal.value],
        content: box(content),
        viewBox: [viewBox.x, viewBox.y, viewBox.width, viewBox.height],
        selectorTransform: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
        background: bg && box(bg),
        color: bg?.querySelector('rect').getAttribute('fill'),
        resolution: canvas.getResolution()
      }
    }
    const layers = canvas => {
      const bg = background(canvas)
      return {
        images: bg?.querySelectorAll('image').length,
        patterns: bg?.querySelectorAll('foreignObject').length
      }
    }
    const image = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'
    b.setBackground('chessboard', image)
    a.setBackground('chessboard', image)
    const both = [layers(a), layers(b)]
    const firstImage = background(a)?.querySelector('image')
    const secondImage = background(b)?.querySelector('image')
    firstImage?.setAttribute('width', '50%')
    secondImage?.setAttribute('width', '75%')
    a.setZoom(1.5)
    a.updateCanvas(300, 200)
    const imageWidths = [firstImage, secondImage].map(img => img?.getAttribute('width'))
    a.setBackground('red')
    const clearedFirst = [layers(a), layers(b)]
    b.updateCanvas(130, 80)
    b.setBackground('blue')
    return { both, imageWidths, clearedFirst, first: read(a), second: read(b), updates }
  })
  expect(result).toEqual({
    both: [{ images: 1, patterns: 1 }, { images: 1, patterns: 1 }],
    imageWidths: ['100%', '75%'],
    clearedFirst: [{ images: 0, patterns: 0 }, { images: 1, patterns: 1 }],
    first: {
      size: [300, 200],
      content: [30, 25, 240, 150],
      viewBox: [0, 0, 160, 100],
      selectorTransform: [1, 0, 0, 1, 30, 25],
      background: [30, 25, 240, 150],
      color: 'red',
      resolution: { w: 160, h: 100, zoom: 1.5 }
    },
    second: {
      size: [130, 80],
      content: [20, 10, 90, 60],
      viewBox: [0, 0, 90, 60],
      selectorTransform: [1, 0, 0, 1, 20, 10],
      background: [20, 10, 90, 60],
      color: 'blue',
      resolution: { w: 90, h: 60, zoom: 1 }
    },
    updates: ['a', 'b']
  })
})
