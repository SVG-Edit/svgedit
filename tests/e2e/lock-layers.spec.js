import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer" id="back"><title>Art</title><circle id="dot" cx="40" cy="40" r="12"/></g>
    <g class="layer" id="front"><title>Guide</title><g id="guide"><rect id="tile" width="60" height="30"/></g></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
})

const layer = page => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())

test('locking the active layer switches editing layers without saving a lock', async ({ page }) => {
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext('guide'))
  await page.getByRole('button', { name: 'Lock layer Guide', exact: true }).click()
  expect(await layer(page)).toBe('Art')
  await expect(page.getByRole('button', { name: 'Lock layer Art', exact: true })).toBeDisabled()
  await expect(page.locator('#selLayerNames option')).toHaveText(['Art'])
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('guide')
    canvas.selectOnly([document.getElementById('tile')])
    return [canvas.getCurrentGroup()?.id || '', canvas.getSelectedElements().filter(Boolean).length,
      canvas.setCurrentLayer('Guide'), canvas.deleteCurrentLayer()]
  })
  expect(result).toEqual(['', 0, false, false])
  await page.locator('#layerlist .lockedname').click()
  expect(await layer(page)).toBe('Art')
  await page.locator('#layerlist .layervis').first().click()
  await expect(page.locator('#front')).toHaveCSS('display', 'none')
  await page.locator('#layerlist .layervis').first().click()
  await expect(page.locator('#front')).not.toHaveCSS('display', 'none')
  const svg = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(svg).not.toContain('locked')
  await setSvgSource(page, svg)
  await expect(page.getByRole('button', { name: 'Lock layer Guide', exact: true })).toBeEnabled()
})

test('locked artwork resists merging and moving until unlocked', async ({ page }) => {
  await page.getByRole('button', { name: 'Lock layer Art', exact: true }).click()
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const drawing = canvas.getCurrentDrawing()
    const before = canvas.undoMgr.getUndoStackSize()
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
    document.getElementById('front').before(defs)
    drawing.identifyLayers()
    canvas.selectOnly([document.getElementById('guide')])
    const moved = canvas.moveSelectedToLayer('Art')
    canvas.mergeLayer()
    canvas.mergeAllLayers()
    return [moved, drawing.getNumLayers(), drawing.isLayerLocked('Art'), canvas.undoMgr.getUndoStackSize() - before]
  })
  expect(result).toEqual([false, 2, true, 0])
  await expect(page.locator('#front > #guide')).toHaveCount(1)
  await page.getByRole('button', { name: 'Unlock layer Art' }).click()
  await page.locator('#layerlist td.layername').getByText('Art', { exact: true }).click()
  expect(await layer(page)).toBe('Art')
})
