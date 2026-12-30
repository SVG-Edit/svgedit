import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = color => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
  <g class="layer" id="art"><title>Art</title><rect x="20" y="20" width="70" height="70" fill="${color}"/></g>
  <g class="layer" id="notes"><title>Notes</title><circle cx="150" cy="100" r="40" fill="${color}"/></g>
</svg>`

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing('red'))
  await page.locator('div#sidepanel_handle').first().click()
})

for (const menu of ['list', 'more']) {
  const root = '#se-cmenu-layers-' + menu
  const open = async page => {
    if (menu === 'list') await page.locator('#layerlist .layervis').last().click({ button: 'right' })
    else await page.locator('#layer_moreopts').click()
    await expect(page.locator(root + ' #cmenu_layers')).toBeVisible()
  }

  test(`Layers (${menu}) closes on Escape and when editing the source`, async ({ page }) => {
    await open(page)
    await page.keyboard.press('Escape')
    await expect(page.locator(root + ' #cmenu_layers')).toBeHidden()
    await open(page)
    await setSvgSource(page, drawing('blue'))
    await expect(page.locator(root + ' #cmenu_layers')).toBeHidden()
  })

  test(`Layers (${menu}) cannot delete a replacement layer with the same ID and title`, async ({ page }) => {
    await open(page)
    // An embedding app can load another SVG without a click outside the menu.
    await page.evaluate(svg => window.svgEditor.svgCanvas.setSvgString(svg), drawing('blue'))
    const undoCount = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
    const before = await undoCount()
    const remove = page.locator(root + ' #se-layer-delete')
    await remove.click()
    await expect(remove).toBeHidden()
    expect(await undoCount()).toBe(before)
    await expect(page.locator('#art rect')).toHaveAttribute('fill', 'blue')
    await expect(page.locator('#notes circle')).toHaveAttribute('fill', 'blue')

    // A fresh menu still acts on its own row or the active layer.
    await open(page)
    await remove.click()
    await expect(page.locator('#svgcontent > g.layer')).toHaveId(menu === 'list' ? 'notes' : 'art')
    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent > g.layer > title')).toHaveText(['Art', 'Notes'])
  })
}

test('More options cannot delete a different layer after the active layer changes', async ({ page }) => {
  await page.locator('#layer_moreopts').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.setCurrentLayer('Art'))
  await page.locator('#se-cmenu-layers-more #se-layer-delete').click()
  await expect(page.locator('#svgcontent > g.layer > title')).toHaveText(['Art', 'Notes'])
})
