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

test('one document move covers differently transformed parents at any zoom', async ({ page }) => {
  const runs = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'), { gridSnapping: true, snappingStep: 50 })
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
      <g class="layer"><title>Drawing</title>
        <rect id="plain" x="5" y="10" width="10" height="10"/>
        <g transform="translate(220 20) rotate(90)"><g transform="scale(2 3)">
          <rect id="nested" transform="rotate(15)" x="10" y="5" width="10" height="10"/>
        </g></g>
        <rect id="other" x="280" y="10" width="10" height="10"/>
      </g></svg>`)
    const items = ['plain', 'nested', 'other'].map(id => canvas.getSvgContent().getElementById(id))
    return [0.5, 1, 3].map(zoom => {
      canvas.setZoom(zoom)
      canvas.updateCanvas(1000, 650)
      canvas.selectOnly(items.slice(0, 2))
      const depth = canvas.undoMgr.getUndoStackSize()
      const before = items.map(elem => elem.getBoundingClientRect())
      const displacement = () => items.map((elem, i) => {
        const box = elem.getBoundingClientRect()
        return [box.x - before[i].x, box.y - before[i].y].map(n => Number((n / zoom).toFixed(3)))
      })
      canvas.moveSelectedElementsInDocument(21, -6)
      const entries = canvas.undoMgr.getUndoStackSize() - depth
      const moved = displacement()
      canvas.undoMgr.undo()
      const undone = displacement()
      canvas.undoMgr.redo()
      const redone = displacement()
      canvas.undoMgr.undo()
      return { entries, moved, undone, redone }
    })
  })
  const moved = [[21, -6], [21, -6], [0, 0]]
  for (const run of runs) {
    expect(run).toEqual({ entries: 1, moved, undone: [[0, 0], [0, 0], [0, 0]], redone: moved })
  }
})

test('a non-invertible parent cancels the move before any object changes', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'))
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">
      <rect width="10" height="10"/><g transform="scale(0)"><rect width="10" height="10"/></g>
    </svg>`)
    const root = canvas.getSvgContent()
    canvas.selectOnly([...root.querySelectorAll('rect')])
    const before = root.outerHTML
    const depth = canvas.undoMgr.getUndoStackSize()
    const command = canvas.moveSelectedElementsInDocument(10, 0)
    return [canvas.getSelectedElements().length, command === undefined, root.outerHTML === before,
      canvas.undoMgr.getUndoStackSize() === depth]
  })
  expect(result).toEqual([2, true, true, true])
})

test('repeated moves translate a selected group and child only once', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'))
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">
      <g class="layer"><title>Drawing</title>
        <g id="pair" transform="translate(3 4)"><rect id="child" width="10" height="10"/></g>
      </g></svg>`)
    const group = canvas.getSvgContent().getElementById('pair')
    const child = group.querySelector('rect')
    canvas.selectOnly([child, group])
    const depth = canvas.undoMgr.getUndoStackSize()
    const outline = canvas.selectorManager.selectorMap.child.selectorRect
    const start = outline.getBoundingClientRect().x
    const before = child.getBoundingClientRect().x
    canvas.moveSelectedElementsInDocument(10, 0, false)
    canvas.moveSelectedElementsInDocument(5, 0, false)
    return [canvas.getSelectedElements().length, child.getBoundingClientRect().x - before,
      outline.getBoundingClientRect().x - start, group.transform.baseVal.numberOfItems,
      child.hasAttribute('transform'), canvas.undoMgr.getUndoStackSize() - depth]
  })
  expect(result).toEqual([2, 15, 15, 1, false, 0])
})

test('document moves respect CSS transforms and small invertible scales', async ({ page }) => {
  const runs = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'))
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      <g class="layer"><title>Drawing</title>
        <text x="20" y="30"><tspan x="20" y="30">A</tspan><tspan dy="8">B</tspan></text>
        <g transform="scale(2)"><rect width="10" height="10"/></g>
        <g id="scaled"><rect width="10" height="10"/></g>
        <g transform="scale(0.00000000001 1)"><rect width="10" height="10"/></g>
      </g></svg>`)
    const root = canvas.getSvgContent()
    const [reset, target, tiny] = root.querySelectorAll('rect')
    reset.parentNode.style.setProperty('transform', 'none', 'important')
    reset.style.setProperty('transform', 'none', 'important')
    target.parentNode.style.transform = 'scale(2)'
    target.style.transform = 'translateX(10px)'
    return [root.querySelector('text'), reset, target, tiny].map(elem => {
      canvas.selectOnly([elem])
      const start = elem.getBoundingClientRect().x
      const delta = () => elem.getBoundingClientRect().x - start
      canvas.moveSelectedElementsInDocument(20, 0)
      const moved = delta()
      canvas.undoMgr.undo()
      const undone = delta()
      canvas.undoMgr.redo()
      return [moved, undone, delta()]
    })
  })
  for (const [moved, undone, redone] of runs) {
    expect(moved).toBeCloseTo(20)
    expect(undone).toBeCloseTo(0)
    expect(redone).toBeCloseTo(20)
  }
})

test('a stylesheet overriding an SVG transform keeps the move on reopen', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const SvgCanvas = (await import('./svgcanvas.js')).default
    const canvas = new SvgCanvas(document.getElementById('drawing'))
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      <style>#box { transform: translateX(10px) !important }</style>
      <rect id="box" transform="translate(4)" width="10" height="10"/>
    </svg>`)
    const box = () => canvas.getSvgContent().getElementById('box')
    const x = () => box().getBoundingClientRect().x
    const start = x()
    canvas.selectOnly([box()])
    canvas.moveSelectedElementsInDocument(20, 0)
    const moved = x() - start
    canvas.undoMgr.undo()
    const undone = x() - start
    canvas.undoMgr.redo()
    const redone = x() - start
    canvas.setSvgString(canvas.getSvgString())
    return [moved, undone, redone, x() - start]
  })
  expect(result).toEqual([20, 0, 20, 20])
})
