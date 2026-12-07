import { test, expect } from './fixtures.js'
import { visitAndApproveStorage, setSvgSource } from './helpers.js'

const layerNames = async (page) => {
  return page.$$eval('#layerlist tbody tr.layer td.layername', (nodes) =>
    nodes.map((n) => n.textContent.trim())
  )
}

const toggleVisibilityFor = async (page, name) => {
  const row = page.locator('#layerlist tbody tr.layer', {
    has: page.locator('td.layername', { hasText: name })
  })
  await row.locator('td.layervis').click()
}

test.describe('Layers panel', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
    const panelHandle = page.locator('div#sidepanel_handle').first()
    await panelHandle.waitFor({ state: 'visible' })
    await panelHandle.click()
    await page.waitForSelector('#layer_new', { state: 'visible' })
  })

  test('creates, renames, toggles and deletes layers', async ({ page }) => {
    const initialNames = await layerNames(page)
    expect(initialNames.length).toBeGreaterThan(0)

    page.once('dialog', (dialog) => dialog.accept('Layer 2'))
    await page.click('#layer_new')
    await expect.poll(() => layerNames(page)).toContain('Layer 2')

    await page.locator('#layerlist td.layername', { hasText: 'Layer 2' }).click()
    page.once('dialog', (dialog) => dialog.accept('Renamed Layer'))
    await page.click('#layer_rename')
    await expect.poll(() => layerNames(page)).toContain('Renamed Layer')

    await toggleVisibilityFor(page, 'Renamed Layer')
    const visibilityClass = await page.$eval(
      '#layerlist tbody tr.layer td.layername:has-text("Renamed Layer")',
      (node) => node.parentElement?.querySelector('td.layervis')?.className || ''
    )
    expect(visibilityClass).toContain('layerinvis')

    const panelHandle = page.locator('div#sidepanel_handle').first()
    await panelHandle.click()
    await panelHandle.click()

    await page.locator('#layerlist td.layername', { hasText: 'Renamed Layer' }).click()
    await page.click('#layer_delete')
    await expect.poll(() => layerNames(page)).not.toContain('Renamed Layer')
  })

  test('preserves literal layer names through selection, rename and SVG round trips', async ({ page }) => {
    const createdName = 'A & B'
    const renamedName = '<quoted "layer"> & 日本語'

    page.once('dialog', (dialog) => dialog.accept(createdName))
    await page.click('#layer_new')
    const created = page.locator('#layerlist td.layername').filter({ hasText: createdName })
    await expect(created).toHaveText(createdName)
    page.once('dialog', (dialog) => dialog.accept('Other layer'))
    await page.click('#layer_new')
    await created.click()
    await expect.poll(() => page.evaluate(() =>
      window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName()
    )).toBe(createdName)

    page.once('dialog', (dialog) => dialog.accept(renamedName))
    await page.click('#layer_rename')
    await expect.poll(() => layerNames(page)).toContain(renamedName)
    await page.locator('#layerlist td.layername').filter({ hasText: renamedName }).click()
    await expect.poll(() => page.evaluate(() =>
      window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName()
    )).toBe(renamedName)

    const documentTitles = () => page.evaluate(() =>
      [...window.svgEditor.svgCanvas.getSvgContent().querySelectorAll('title')]
        .map(title => title.textContent)
    )
    await page.locator('#tool_undo').click()
    await expect.poll(documentTitles).toContain(createdName)
    await expect.poll(documentTitles).not.toContain(renamedName)
    await page.locator('#tool_redo').click()
    await expect.poll(documentTitles).toContain(renamedName)

    const source = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, source)
    await expect.poll(() => layerNames(page)).toContain(renamedName)
    await page.locator('#layerlist td.layername').filter({ hasText: renamedName }).click()
    await expect.poll(() => page.evaluate(() =>
      window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName()
    )).toBe(renamedName)
  })
})
