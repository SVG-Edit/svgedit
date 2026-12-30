import { test, expect } from './fixtures.js'
import { clickDrawing, openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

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
  const original = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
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
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toBe(original)
  await page.locator('#layerlist .layervis').first().click()
  await expect(page.locator('#front')).toHaveCSS('display', 'none')
  await page.locator('#layerlist .layervis').first().click()
  await expect(page.locator('#front')).not.toHaveCSS('display', 'none')
  const svg = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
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
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setCurrentLayer('Guide')
    canvas.selectOnly([document.getElementById('guide')])
    canvas.moveSelectedToLayer('Art')
  })
  await expect(page.locator('#back > #guide')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeLayer())
  await expect(page.locator('#svgcontent > g.layer')).toHaveCount(1)
  await expect(page.locator('#back > #guide')).toHaveCount(1)
})

test('Delete Layer from the eye icon targets that row and keeps the active artwork', async ({ page }) => {
  const art = page.locator('#layerlist tr.layer').filter({ hasText: 'Art' })
  await art.locator('.layervis').click({ button: 'right' })
  expect(await layer(page)).toBe('Guide')
  await page.locator('#se-cmenu-layers-list').getByText('Delete Layer', { exact: true }).click()
  await expect(page.locator('#front #tile')).toBeVisible()
  await expect(page.locator('#back')).toHaveCount(0)
  await expect(page.locator('#dot')).toHaveCount(0)

  await page.locator('#tool_undo').click()
  await expect(page.locator('#back #dot')).toBeVisible()
  await page.locator('#tool_redo').click()
  await expect(page.locator('#dot')).toHaveCount(0)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  await expect(page.locator('#front #tile')).toBeVisible()
  await expect(page.locator('#back')).toHaveCount(0)
  await expect(page.locator('#dot')).toHaveCount(0)
})

test('locking a layer while its menu is open cancels the delete', async ({ page }) => {
  // Keep two layers editable so the last-layer safeguard cannot mask a wrong delete.
  page.once('dialog', dialog => dialog.accept('Sketch'))
  await page.locator('#layer_new').click()
  expect(await layer(page)).toBe('Sketch')
  const art = page.locator('#layerlist tr.layer').filter({ hasText: 'Art' })
  await art.locator('.layervis').click({ button: 'right' })
  await page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().setLayerLocked('Art', true))
  await page.locator('#se-cmenu-layers-list').getByText('Delete Layer', { exact: true }).click()
  expect(await layer(page)).toBe('Sketch')
  await expect(page.locator('#svgcontent > g.layer > title')).toHaveText(['Art', 'Guide', 'Sketch'])
  await expect(page.locator('#back #dot')).toBeVisible()
})

test('right-clicking a locked row or its padlock cannot delete the active layer', async ({ page }) => {
  await page.getByRole('button', { name: 'Lock layer Art', exact: true }).click()
  const menu = page.locator('#se-cmenu-layers-list #se-layer-delete')
  const rows = page.locator('#layerlist tr.layer')
  for (const cell of ['.lockedname', '.layerlock button', '.layervis']) {
    await rows.first().locator('.layername').click({ button: 'right' })
    await expect(menu).toBeVisible()
    await rows.last().locator(cell).dispatchEvent('contextmenu', { button: 2 })
    await expect(menu).toBeHidden()
    expect(await layer(page)).toBe('Guide')
  }
  await expect(page.locator('#front #tile')).toHaveCount(1)
})

test('locking through the drawing API exits the locked group and clears selection', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const drawing = canvas.getCurrentDrawing()
    canvas.setContext('guide')
    drawing.setCurrentLayer('Art')
    canvas.selectOnly([document.getElementById('tile')])
    const selected = canvas.getSelectedElements()[0]?.id
    drawing.setLayerLocked('Guide', true)
    drawing.identifyLayers()
    const state = [selected, canvas.getCurrentGroup()?.id || '', canvas.getSelectedElements().filter(Boolean).length,
      drawing.isLayerLocked('Guide'), drawing.getCurrentLayerName()]
    canvas.setContext('back')
    canvas.setContext('guide')
    return [...state, canvas.getCurrentGroup()?.id]
  })
  expect(result).toEqual(['tile', '', 0, true, 'Art', 'back'])
})

test('merge all works again after unlocking the source layer', async ({ page }) => {
  await page.getByRole('button', { name: 'Lock layer Guide', exact: true }).click()
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
  await expect(page.locator('#front > #guide')).toHaveCount(1)
  await page.getByRole('button', { name: 'Unlock layer Guide', exact: true }).click()
  await page.evaluate(() => window.svgEditor.svgCanvas.mergeAllLayers())
  await expect(page.locator('#svgcontent > g.layer')).toHaveCount(1)
  await expect(page.locator('#back > #guide')).toHaveCount(1)
})

test('fitting the page cannot crop a locked reference or move just the editable artwork', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title><rect id="reference" x="200" y="60" width="50" height="50"/></g>
    <g class="layer"><title>Guide</title><rect x="220" y="80" width="10" height="10"/></g>
  </svg>`)
  await page.getByRole('button', { name: 'Lock layer Art', exact: true }).click()
  const snapshot = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return [canvas.getSvgString(), canvas.undoMgr.getUndoStackSize()]
  })
  const before = await snapshot()
  const fitted = await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))
  expect(await snapshot()).toEqual(before)
  expect(fitted).toBe(false)
  await openMainMenu(page)
  await page.locator('#tool_docprops').click()
  await page.locator('#resolution').selectOption('content')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('se-elix-alert-dialog')).toContainText('Unlock')
  await page.locator('se-elix-alert-dialog button').click()
  await page.locator('#tool_docprops_cancel').click()
  await page.getByRole('button', { name: 'Unlock layer Art', exact: true }).click()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.setResolution('fit'))).toBe(true)
  await expect(page.locator('#reference')).toHaveAttribute('x', '0')
})

test('a shape that still receives clicks on a locked layer stays out of the selection', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const tile = page.locator('#tile')
  await tile.evaluate(el => { el.style.pointerEvents = 'all' })
  await page.getByRole('button', { name: 'Lock layer Guide', exact: true }).click()
  expect(await layer(page)).toBe('Art')

  const selected = () => page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean).map(el => el.id))
  await tile.click()
  expect(await selected()).toEqual([])
  await page.locator('#dot').click()
  expect(await selected()).toEqual(['dot'])
  expect(errors).toEqual([])
})

for (const action of ['locking', 'switching']) {
  for (const stage of ['node editing', 'Add sub-path', 'an unfinished sub-path']) {
    test(`${action} the active layer during ${stage} leaves its path intact`, async ({ page }) => {
      const rotation = action === 'locking' ? 'transform="rotate(18 120 120)"' : ''
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300">
        <g class="layer" id="art"><title>Art</title></g>
        <g class="layer" id="guide"><title>Guide</title><path id="outline" ${rotation} d="M80 70 L230 70 L230 210 L80 210z" fill="gold"/></g>
      </svg>`)
      const outline = page.locator('#outline')
      await outline.dblclick()
      const geometry = () => outline.evaluate(el => [el.getAttribute('d'), el.getAttribute('transform')])
      const original = await geometry()
      const historySize = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
      const before = await historySize()
      const grip = page.locator('#pathpointgrip_1')
      await expect(grip).toBeVisible()
      if (stage === 'node editing') {
        await grip.click({ force: true })
      } else {
        await page.locator('#tool_add_subpath').click()
        if (stage === 'an unfinished sub-path') {
          await clickDrawing(page, 280, 70)
          await clickDrawing(page, 350, 150)
          await expect(page.locator('#guide path')).toHaveCount(2)
        }
      }
      if (action === 'locking') {
        await page.getByRole('button', { name: 'Lock layer Guide', exact: true }).click()
      } else {
        await page.locator('#layerlist td.layername').getByText('Art', { exact: true }).click()
      }
      expect(await layer(page)).toBe('Art')
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getMode())).toBe('select')
      await expect(grip).toBeHidden()
      await expect(page.locator('#guide path')).toHaveCount(1)
      expect(await historySize()).toBe(before)
      expect(await geometry()).toEqual(original)

      await page.locator('#tool_path').click()
      for (const [x, y] of [[280, 70], [350, 150], [280, 220], [280, 70]]) {
        await clickDrawing(page, x, y)
      }
      expect(await geometry()).toEqual(original)
      await expect(page.locator('#art path')).toHaveCount(1)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#art path')).toHaveCount(0)
      expect(await geometry()).toEqual(original)
    })
  }
}
