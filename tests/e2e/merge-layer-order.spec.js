import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const bottom = '<g class="layer"><title>Bottom</title><rect width="20" height="20"/></g>'
const middle = '<g class="layer"><title>Middle</title><rect id="red" width="60" height="60" fill="red"/></g>'
const top = '<g class="layer"><title>Top</title><circle cx="90" cy="90" r="5"/></g>'
const between = '<switch><rect width="60" height="60" fill="blue"/></switch>'

for (const [action, layers] of [
  ['mergeLayer', bottom + between + middle],
  ['mergeAllLayers', bottom + between + middle + top],
  ['mergeAllLayers', bottom + middle + between + top]
]) {
  test(`${action} leaves a switch below ${layers.endsWith(between + top) ? 'Top' : 'Middle'} in place`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${layers}</svg>`)
    const result = await page.evaluate(action => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setCurrentLayer('Middle')
      canvas.selectOnly([canvas.getElement('red')])
      const snapshot = () => ({
        svg: canvas.getSvgString(),
        layer: canvas.getCurrentDrawing().getCurrentLayerName(),
        selection: canvas.getSelectedElements().filter(Boolean).map(el => el.id),
        undo: canvas.undoMgr.getUndoStackSize()
      })
      const before = snapshot()
      canvas[action]()
      return [before, snapshot()]
    }, action)
    expect(result[0].selection).toEqual(['red'])
    expect(result[1]).toEqual(result[0])
  })
}

test('merge all still crosses non-painting definitions', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
    ${bottom}<defs><linearGradient id="fade"/></defs>${middle}<style>circle { fill: green }</style>${top}
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
  await expect(page.locator('#svgcontent .layer')).toHaveCount(1)
  await expect(page.locator('#svgcontent .layer rect + #red + circle')).toHaveCount(1)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#svgcontent .layer')).toHaveCount(3)
})
