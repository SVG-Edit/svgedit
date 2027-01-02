import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = color => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
  <g class="layer" id="art"><title>Art</title><rect x="20" y="20" width="70" height="70" fill="${color}"/></g>
  <g class="layer" id="notes"><title>Notes</title><circle cx="150" cy="100" r="40" fill="${color}"/><ellipse cx="250" cy="100" rx="25" ry="15"/></g>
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

  test(`Layers (${menu}) refuses Merge Down when the destination changes`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
      <g class="layer" id="base"><title>Base</title></g>
      <g class="layer" id="art"><title>Art</title></g>
      <g class="layer" id="notes"><title>Notes</title><circle cx="150" cy="100" r="40"/></g>
    </svg>`)
    if (menu === 'list') {
      await page.locator('#layerlist .layervis').first().click({ button: 'right' })
    } else {
      await open(page)
    }
    const merge = page.locator(root + ' #se-merge-down')
    await expect(merge).toBeVisible()
    const before = await page.evaluate(menu => {
      const canvas = window.svgEditor.svgCanvas
      const current = canvas.getCurrentDrawing()
      const source = current.getCurrentLayer()
      const destination = current.getMergeTarget()
      if (menu === 'more') {
        canvas.setCurrentLayerPosition(1)
      } else {
        destination.replaceWith(destination.cloneNode(true))
        current.identifyLayers()
      }
      return {
        sameSource: source === current.getCurrentLayer(),
        sameTarget: destination === current.getMergeTarget(),
        target: current.getMergeTarget()?.id,
        undo: canvas.undoMgr.getUndoStackSize()
      }
    }, menu)
    const target = menu === 'more' ? 'base' : 'art'
    expect(before).toMatchObject({ sameSource: true, sameTarget: false, target })
    await merge.click()
    await expect(merge).toBeHidden()
    await expect(page.locator('#notes circle')).toHaveCount(1)
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(before.undo)

    // A new menu may merge into the new destination.
    await page.locator('#layer_moreopts').click()
    await page.locator('#se-cmenu-layers-more #se-merge-down').click()
    await expect(page.locator('#' + target + ' circle')).toHaveCount(1)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#notes circle')).toHaveCount(1)
  })
}

test('More options cannot delete a different layer after the active layer changes', async ({ page }) => {
  await page.locator('#layer_moreopts').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.setCurrentLayer('Art'))
  await page.locator('#se-cmenu-layers-more #se-layer-delete').click()
  await expect(page.locator('#svgcontent > g.layer > title')).toHaveText(['Art', 'Notes'])
})

for (const change of ['selection', 'drawing', 'destination', 'lock state']) {
  test(`Move to Layer ignores a confirmation after the ${change} changes`, async ({ page }) => {
    await page.evaluate(() => {
      window.svgEditor.svgCanvas.selectOnly([document.querySelector('#notes circle')], true)
    })
    const select = page.locator('#selLayerNames select')
    const ok = page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Ok', exact: true })
    await select.selectOption({ label: 'Art' })
    await expect(ok).toBeVisible()

    // An extension can update the document while the editor awaits confirmation.
    const before = await page.evaluate(({ change, svg }) => {
      const canvas = window.svgEditor.svgCanvas
      const current = canvas.getCurrentDrawing()
      if (change === 'drawing') {
        canvas.setSvgString(svg)
        canvas.selectOnly([document.querySelector('#notes circle')], true)
      } else if (change === 'selection') {
        canvas.selectOnly([document.querySelector('#notes ellipse')], true)
      } else if (change === 'destination') {
        const art = current.getLayerByName('Art')
        art.replaceWith(art.cloneNode(true))
        current.identifyLayers()
      } else {
        current.setLayerLocked('Art', true)
      }
      return canvas.undoMgr.getUndoStackSize()
    }, { change, svg: drawing('blue') })
    await ok.click()
    await expect(ok).toBeHidden()
    await expect(page.locator('#art circle, #art ellipse')).toHaveCount(0, { timeout: 1000 })
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(before)
    await expect(select).toHaveValue('Notes')

    if (change === 'lock state') {
      await page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().setLayerLocked('Art', false))
    }
    const moved = page.locator(change === 'selection' ? '#art ellipse' : '#art circle')
    // Only a successful move should consume the first-use prompt.
    await select.selectOption({ label: 'Art' })
    await ok.click()
    await expect(moved).toHaveCount(1)
    await page.locator('#tool_undo').click()
    await expect(moved).toHaveCount(0)
  })
}
