import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120">
    <g class="layer" id="back"><title>Art</title><rect width="20" height="20"/></g>
    <g class="layer" id="middle" display="none"><title>Art</title><circle r="5"/></g>
    <g class="layer" id="front" opacity="0.5"><title>Notes</title><text y="40">Notes</text></g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.layersPanel.toggleSidePanel(true))
})

const historySize = page => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
const visibility = page => page.locator('#svgcontent .layer').evaluateAll(layers =>
  layers.map(layer => getComputedStyle(layer).display !== 'none'))

test('Tab reaches layer names and visibility buttons even for hidden layers', async ({ page }) => {
  const before = await historySize(page)
  const rows = page.locator('#layerlist')
  const notes = rows.getByRole('button', { name: 'Layer visibility Notes', exact: true })
  const art = rows.getByRole('button', { name: 'Layer visibility Art (2)', exact: true })
  const name = rows.getByRole('button', { name: 'Art (2)', exact: true })
  await page.locator('#layer_search').focus()
  await page.keyboard.press('Tab')
  await expect(notes).toBeFocused()
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await expect(rows.getByRole('button', { name: 'Notes', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(rows.getByRole('button', { name: 'Lock layer Notes' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(art).toBeFocused()
  await expect(art).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Space')
  await expect(art).toBeFocused()
  await expect(art).toHaveAttribute('aria-pressed', 'true')
  expect(await visibility(page)).toEqual([true, true, true])
  expect(await historySize(page)).toBe(before + 1)
  await expect(rows.locator('.layersel')).toHaveText('Notes')
  await page.keyboard.press('Tab')
  await expect(name).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(name).toHaveAttribute('aria-current', 'true')
  await expect(rows.locator('[aria-current=true]')).toHaveCount(1)
  await expect(rows.locator('.layersel')).toHaveText('Art (2)')
  await expect(page.locator('#objectlist option')).toHaveCount(1)
  await page.locator('#tool_undo').click()
  await expect(art).toHaveAttribute('aria-pressed', 'false')
  expect(await visibility(page)).toEqual([true, false, true])
  await page.locator('#tool_redo').click()
  await expect(art).toHaveAttribute('aria-pressed', 'true')
})

test('a locked layer can be hidden with Enter but cannot be selected', async ({ page }) => {
  const rows = page.locator('#layerlist')
  await rows.getByRole('button', { name: 'Lock layer Art', exact: true }).click()
  const row = rows.locator('tr.layer').last()
  await expect(row.locator('.layervis button')).toHaveCount(1)
  await expect(row.getByRole('button', { name: 'Art', exact: true })).toHaveCount(0)
  await row.locator('.layervis button').press('Enter')
  expect(await visibility(page)).toEqual([false, false, true])
  await expect(rows.locator('.layersel')).toHaveText('Notes')
})

test('layer controls follow the language and return mouse focus to the canvas', async ({ page }) => {
  await page.evaluate(async () => {
    const i18n = window.svgEditor.i18next
    i18n.addResourceBundle('fr', 'translation', { layers: { visibility: 'Visibilité du calque' } })
    await i18n.changeLanguage('fr')
  })
  const rows = page.locator('#layerlist')
  const eye = rows.getByRole('button', { name: 'Visibilité du calque Art', exact: true })
  await eye.click()
  await expect(eye).not.toBeFocused()
  await rows.getByRole('button', { name: 'Notes', exact: true }).click()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('isolate a hidden layer by its row and restore mixed visibility with one undo', async ({ page }) => {
  const before = await historySize(page)
  const rows = page.locator('#layerlist tr.layer')
  await rows.nth(1).locator('.layervis').click({ button: 'right' })
  await page.locator('#se-cmenu-layers-list').getByText('Show Only This Layer').click()
  expect(await visibility(page)).toEqual([false, true, false])
  await expect(rows.nth(1)).toHaveClass(/layersel/)
  await expect(rows.locator('.layerinvis')).toHaveCount(2)
  await expect(page.locator('#objectlist option')).toHaveCount(1)
  expect(await historySize(page)).toBe(before + 1)
  await page.locator('#tool_undo').click()
  expect(await visibility(page)).toEqual([true, false, true])
  await expect(rows.locator('.layerinvis')).toHaveCount(1)
  await page.locator('#tool_redo').click()
  expect(await visibility(page)).toEqual([false, true, false])
  await expect(page.locator('#front')).toHaveAttribute('opacity', '0.5')
})

test('show all and isolate the current layer without redundant history entries', async ({ page }) => {
  const action = async label => {
    await page.locator('#layer_moreopts').click()
    await page.locator('#se-cmenu-layers-more').getByText(label).click()
  }
  await page.locator('#layerlist .layername').last().click()
  const before = await historySize(page)
  await action('Show Only This Layer')
  expect(await visibility(page)).toEqual([true, false, false])
  await action('Show Only This Layer')
  expect(await historySize(page)).toBe(before + 1)
  await action('Show All Layers')
  expect(await visibility(page)).toEqual([true, true, true])
  await action('Show All Layers')
  expect(await historySize(page)).toBe(before + 2)
  await page.locator('#tool_undo').click()
  expect(await visibility(page)).toEqual([true, false, false])
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await visibility(page)).toEqual([true, false, false])
})

test('the layer menu fits above a low row and supports keyboard activation', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 })
  const row = page.locator('#layerlist tr.layer').last()
  await row.locator('.layername').evaluate(cell => {
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 800, clientY: 410, button: 2 }))
  })
  const command = page.locator('#se-cmenu-layers-list').getByText('Show All Layers')
  await expect(command).toBeInViewport({ ratio: 1 })
  await command.press('Enter')
  expect(await visibility(page)).toEqual([true, true, true])
  await expect(command).toBeHidden()
})

test('show all exits Layer View and preserves selected artwork', async ({ page }) => {
  await page.locator('#layerlist .layername').last().click()
  await page.locator('#tool_layerView').click()
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.selectOnly([document.querySelector('#back rect')])
  })
  expect(await visibility(page)).toEqual([true, false, false])
  await page.locator('#layer_moreopts').click()
  await page.locator('#se-cmenu-layers-more').getByText('Show All Layers').click()
  expect(await visibility(page)).toEqual([true, true, true])
  await expect(page.locator('#layerlist .layerinvis')).toHaveCount(0)
  await expect(page.locator('#layerlist .layervis [aria-pressed=true]')).toHaveCount(3)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0] === document.querySelector('#back rect'))).toBe(true)
  await page.locator('#layerlist .layername').first().click()
  expect(await visibility(page)).toEqual([true, true, true])
})

test('isolating a different row notifies extensions of the new active layer', async ({ page }) => {
  const changes = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const events = []
    const run = canvas.runExtensions
    canvas.runExtensions = (name, ...args) => {
      if (name === 'layersChanged' || name === 'layerVisChanged') {
        events.push([name, canvas.getCurrentDrawing().getCurrentLayer().id])
      }
      return run(name, ...args)
    }
    window.svgEditor.layersPanel.showLayers('Art')
    return events
  })
  expect(changes).toEqual([['layerVisChanged', 'back'], ['layersChanged', 'back']])
})

test('show all updates the eye even when the hidden layer name is not selectable', async ({ page }) => {
  const row = page.locator('#layerlist tr.layer').nth(1)
  await row.locator('.layername').evaluate(el => { el.className = 'lockedname' })
  await page.locator('#layer_moreopts').click()
  await page.locator('#se-cmenu-layers-more').getByText('Show All Layers').click()
  expect(await visibility(page)).toEqual([true, true, true])
  await expect(row.locator('.layervis')).not.toHaveClass(/layerinvis/)
})

test('switching Layer View off keeps layers hidden that were hidden before', async ({ page }) => {
  const rows = page.locator('#layerlist tr.layer')
  const current = await rows.evaluateAll(list => list.findIndex(row => row.classList.contains('layersel')))
  expect(current).toBe(0)
  await page.locator('#tool_layerView').click()
  expect(await visibility(page)).toEqual([false, false, true])
  await expect(page.locator('#layerlist .layerinvis')).toHaveCount(2)
  await expect(rows.locator('.layervis [aria-pressed=false]')).toHaveCount(2)
  await page.locator('#tool_layerView').click()
  expect(await visibility(page)).toEqual([true, false, true])
  await expect(page.locator('#layerlist .layerinvis')).toHaveCount(1)
  await expect(rows.nth(1).locator('.layervis')).toHaveClass(/layerinvis/)

  // The current layer stays visible, also when it was hidden before
  await page.locator('#tool_layerView').click()
  await rows.nth(1).locator('.layername').click()
  expect(await visibility(page)).toEqual([false, true, false])
  await page.locator('#tool_layerView').click()
  expect(await visibility(page)).toEqual([true, true, true])
})

test('Layer View still knows a hidden layer after it was renamed', async ({ page }) => {
  await page.locator('#tool_layerView').click()
  await page.locator('#layerlist .layername').nth(1).click()
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.renameCurrentLayer('Renamed')
    window.svgEditor.layersPanel.populateLayers()
  })
  await page.locator('#layerlist .layername').first().click()
  expect(await visibility(page)).toEqual([false, false, true])
  for (let i = 0; i < 2; i++) {
    await page.locator('#tool_layerView').click()
    expect(await visibility(page)).toEqual([true, false, true])
    await page.locator('#tool_layerView').click()
  }
})

test('Layer View shows the layers it has hidden after an eye icon switched it off', async ({ page }) => {
  const rows = page.locator('#layerlist tr.layer')
  await page.locator('#tool_layerView').click()
  // Hiding the current layer by its eye leaves Layer View
  await rows.first().locator('.layervis').click()
  await expect(page.locator('#tool_layerView')).toHaveJSProperty('pressed', false)
  expect(await visibility(page)).toEqual([false, false, false])
  await page.locator('#tool_layerView').click()
  await page.locator('#tool_layerView').click()
  expect(await visibility(page)).toEqual([true, false, true])
})

test('Layer View remembers the hidden layers of a drawing that is opened while it is on', async ({ page }) => {
  await page.locator('#tool_layerView').click()
  for (const hidden of ['Wires', 'Walls']) {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
      ${['Wires', 'Walls', 'Top'].map(name => `<g class="layer" ${name === hidden ? 'display="none"' : ''}><title>${name}</title>
        <rect width="20" height="20"/></g>`).join('')}
    </svg>`)
    await expect.poll(() => visibility(page)).toEqual([false, false, true])
    await page.locator('#tool_layerView').click()
    expect(await visibility(page)).toEqual([hidden !== 'Wires', hidden !== 'Walls', true])
    await page.locator('#tool_layerView').click()
  }
})

const styledLayers = page => setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120">
  <style>#guide { display: none !important } #art { display: inline }</style>
  <g id="guide" class="layer"><title>Guide</title><rect width="80" height="40"/></g>
  <g id="art" class="layer" display="none"><title>Art</title><circle r="20"/></g>
  <g id="notes" class="layer"><title>Notes</title><text y="20">Notes</text></g>
</svg>`)

test('the eye reflects stylesheet visibility and can reveal a hidden guide', async ({ page }) => {
  await styledLayers(page)
  const guide = page.locator('#guide')
  const eyes = page.locator('#layerlist .layervis')
  expect(await visibility(page)).toEqual([false, true, true])
  expect(await eyes.evaluateAll(cells => cells.map(cell => cell.classList.contains('layerinvis')))).toEqual([false, false, true])
  await eyes.last().click()
  expect(await visibility(page)).toEqual([true, true, true])
  await page.locator('#tool_undo').click()
  expect(await visibility(page)).toEqual([false, true, true])
  await expect(guide).not.toHaveAttribute('display')
  expect(await guide.evaluate(el => el.style.display)).toBe('')
  await page.locator('#tool_redo').click()
  expect(await visibility(page)).toEqual([true, true, true])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await visibility(page)).toEqual([true, true, true])
})

test('isolating a styled layer overrides display rules in one undo step', async ({ page }) => {
  await styledLayers(page)
  const before = await historySize(page)
  const rows = page.locator('#layerlist tr.layer')
  await rows.last().locator('.layervis').click({ button: 'right' })
  await page.locator('#se-cmenu-layers-list').getByText('Show Only This Layer').click()
  expect(await visibility(page)).toEqual([true, false, false])
  expect(await historySize(page)).toBe(before + 1)
  await page.locator('#tool_undo').click()
  expect(await visibility(page)).toEqual([false, true, true])
  await page.locator('#tool_redo').click()
  expect(await visibility(page)).toEqual([true, false, false])
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await visibility(page)).toEqual([true, false, false])
})
