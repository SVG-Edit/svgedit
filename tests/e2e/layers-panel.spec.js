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

test('keeps shapes and history unchanged until a layer move is confirmed', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Source</title>
      <rect id="shape" x="100" y="100" width="140" height="70" fill="green"/>
    </g>
    <g class="layer"><title>Destination</title></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#layerlist td.layername').getByText('Source', { exact: true }).click()
  const shape = page.locator('#shape')
  await shape.click()
  const layer = shape.locator('..').locator('title')
  const select = page.locator('#selLayerNames select')
  const dialog = page.locator('se-elix-alert-dialog')
  const undoCount = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const initialUndoCount = await undoCount()
  await expect(select).toHaveValue('Source')

  await select.selectOption('Destination')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await expect(layer).toHaveText('Source')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(select).toHaveValue('Source')
  await expect(layer).toHaveText('Source')
  expect(await undoCount()).toBe(initialUndoCount)

  await select.selectOption('Destination')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(select).toHaveValue('Source')
  await expect(layer).toHaveText('Source')

  await select.selectOption('Destination')
  await dialog.getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(layer).toHaveText('Destination')
  expect(await undoCount()).toBe(initialUndoCount + 1)
})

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

test('moves a selected shape to a layer with punctuation in its name', async ({ page }) => {
  await visitAndApproveStorage(page)
  const panelHandle = page.locator('div#sidepanel_handle')
  await panelHandle.click()
  const source = await page.locator('#layerlist td.layername').first().textContent()
  const destination = 'Review, draft :: 日本語 & notes'
  page.once('dialog', dialog => dialog.accept(destination))
  await page.locator('#layer_new').click()
  await page.locator('#layerlist td.layername').getByText(source, { exact: true }).click()

  await page.locator('#tools_rect').click()
  const content = await page.locator('#svgcontent').boundingBox()
  await page.mouse.move(content.x + 80, content.y + 80)
  await page.mouse.down()
  await page.mouse.move(content.x + 180, content.y + 140)
  await page.mouse.up()

  const shape = page.locator('#svgcontent rect')
  await expect(shape.locator('..').locator('title')).toHaveText(source)

  const select = page.locator('#selLayerNames select')
  await expect(select.locator('option')).toHaveText([destination, source])
  await expect(select).toHaveValue(source)
  await select.selectOption({ label: destination })
  await page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(shape.locator('..').locator('title')).toHaveText(destination)
})

test('moves a selection from another layer into the active layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Source</title><rect id="shape" width="60" height="60" fill="red"/></g>
    <g class="layer"><title>Destination</title></g>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setCurrentLayer('Destination')
    canvas.selectOnly([document.getElementById('shape')])
    document.getElementById('selLayerNames').dispatchEvent(new CustomEvent('change', { detail: { value: 'Destination' } }))
  })
  await page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Ok', exact: true }).click()
  await expect(page.locator('#shape').locator('..').locator('title')).toHaveText('Destination')
})

test('selects overlapping objects in paint order on the active layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Shapes</title>
      <rect id="back" width="80" height="80"/>
      <rect id="front" width="80" height="80"/>
    </g>
    <g class="layer"><title>Other</title><circle id="dot" cx="40" cy="40" r="30"/></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  const layers = page.locator('#layerlist td.layername')
  await layers.getByText('Shapes', { exact: true }).click()
  const list = page.locator('#objectlist')
  await expect(list.locator('option')).toHaveText(['rect #front', 'rect #back'])
  await list.selectOption('back')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0].id)).toBe('back')

  await page.locator('#front').click()
  await expect(list).toHaveValue('front')
  await layers.getByText('Other', { exact: true }).click()
  await expect(list.locator('option')).toHaveText(['circle #dot'])
  await toggleVisibilityFor(page, 'Other')
  await expect(list.locator('option')).toHaveCount(0)
  await toggleVisibilityFor(page, 'Other')
  await expect(list.locator('option')).toHaveText(['circle #dot'])
})

test('lists visible children and restores the layer after leaving a group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Shapes</title>
      <rect id="base" width="40" height="40"/>
      <g id="group"><circle id="child" cx="90" cy="90" r="20"/></g>
      <rect id="hidden" width="50" height="50"/>
    </g>
  </svg>`)
  await page.addStyleTag({ content: '#hidden { visibility: hidden }' })
  await page.locator('div#sidepanel_handle').first().click()
  const options = page.locator('#objectlist option')
  await expect(options).toHaveText(['g #group', 'rect #base'])
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext('group'))
  await expect(options).toHaveText(['circle #child'])
  await page.evaluate(() => window.svgEditor.svgCanvas.leaveContext())
  await expect(options).toHaveText(['g #group', 'rect #base'])
})
