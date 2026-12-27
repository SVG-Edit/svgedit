import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('Fit to all content includes both visible layers and skips hidden layers and defs', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Left</title><rect x="10" y="20" width="40" height="40"/></g>
    <g class="layer" display="none"><title>Hidden</title><rect x="700" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Right</title><rect x="310" y="20" width="40" height="40"/></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const fit = target => {
      const { zoom, bbox } = canvas.setBBoxZoom(target, 400, 200)
      return [zoom, bbox.x, bbox.width]
    }
    return [fit('layer'), fit('content')]
  })
  expect(result).toEqual([[4.25, 310, 40], [1, 10, 340]])
})

test('Fit to all content preserves layer transforms and ignores empty layers', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <g class="layer" transform="translate(100 20)"><title>First</title><rect x="10" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Last</title><rect x="410" y="40" width="40" height="40"/></g>
    <g class="layer"><title>Empty</title></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const layer = canvas.getCurrentDrawing().getCurrentLayer()
    const { zoom, bbox } = canvas.setBBoxZoom('content', 400, 200)
    return [zoom, bbox.x, bbox.y, bbox.width, bbox.height, canvas.getCurrentDrawing().getCurrentLayer() === layer]
  })
  expect(result).toEqual([1, 110, 40, 340, 40, true])
})

test('resizing to artwork moves both layers together and leaves definitions untouched', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Left</title><rect id="first" x="10" y="20" width="40" height="40"/></g>
    <g class="layer"><title>Right</title><rect id="last" x="310" y="20" width="40" height="40"/></g>
  </svg>`)
  const states = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const read = () => {
      const { w, h } = canvas.getResolution()
      return [w, h, ...['first', 'last', 'unused'].map(id => Number(document.getElementById(id).getAttribute('x')))]
    }
    const before = read()
    canvas.setResolution('fit')
    const after = read()
    canvas.undoMgr.undo()
    const undone = read()
    canvas.undoMgr.redo()
    return [before, after, undone, read()]
  })
  const before = [800, 300, 10, 310, 900]
  const after = [340, 40, 0, 300, 900]
  expect(states).toEqual([before, after, before, after])
})

test('resizing to artwork leaves a page with only definitions and empty layers alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300">
    <defs><rect id="unused" x="900" width="1500" height="200"/></defs>
    <g class="layer"><title>Empty</title></g>
  </svg>`)
  const state = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const changed = canvas.setResolution('fit')
    const { w, h } = canvas.getResolution()
    return [changed, w, h, document.getElementById('unused').getAttribute('x')]
  })
  expect(state).toEqual([false, 800, 300, '900'])
})
