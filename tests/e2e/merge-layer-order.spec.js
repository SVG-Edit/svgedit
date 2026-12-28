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

for (const command of ['Merge Down', 'Merge All']) {
  test(`blocked ${command} from the layer menu keeps the selection`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${bottom}${between}${middle}</svg>`)
    await page.locator('div#sidepanel_handle').first().click()
    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([canvas.getElement('red')])
    })
    await page.locator('#layerlist .layervis').first().click({ button: 'right' })
    await page.locator('#se-cmenu-layers-list').getByText(command, { exact: true }).click()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0]?.id)).toBe('red')
  })
}

test('blocked Merge Down on a different row keeps the active layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${bottom}${between}${middle}${top}</svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#layerlist tr.layer').filter({ hasText: 'Middle' }).locator('.layervis').click({ button: 'right' })
  await page.locator('#se-cmenu-layers-list').getByText('Merge Down', { exact: true }).click()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())).toBe('Top')
})

for (const action of ['mergeLayer', 'mergeAllLayers']) {
  test(`${action} skips empty groups but respects nested artwork`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${bottom}${middle}</svg>`)
    const counts = await page.evaluate(action => {
      const canvas = window.svgEditor.svgCanvas
      const drawing = canvas.getCurrentDrawing()
      // Insert after import so the editor doesn't collect the group into a new layer.
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      drawing.getLayerByName('Middle').before(group)
      group.innerHTML = '<g><rect width="10" height="10"/></g><defs><circle r="2"/></defs>'
      canvas[action]()
      const blocked = drawing.getNumLayers()
      group.querySelector('rect').remove()
      canvas[action]()
      return [blocked, drawing.getNumLayers()]
    }, action)
    expect(counts).toEqual([2, 1])
  })
}
