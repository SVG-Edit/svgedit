import { test, expect } from './fixtures.js'
import { dragOnCanvas, visitAndApproveStorage, setSvgSource } from './helpers.js'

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

async function openObjectList (page, shapes) {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Shapes</title>${shapes}</g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  return page.locator('#objectlist')
}

for (const action of ['select', 'create', 'isolate']) {
  test(`leaves group editing when you ${action} another layer`, async ({ page }) => {
    const target = action === 'create' ? 'Draft' : 'Paper'
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer" id="paper"><title>Paper</title></g>
      <g class="layer" id="ink"><title>Ink</title>
        <g id="symbol"><circle id="dot" cx="195" cy="170" r="32"/></g>
      </g>
    </svg>`)
    await page.locator('div#sidepanel_handle').first().click()
    await page.locator('#dot').dblclick()
    await expect(page.locator('#objectlist option')).toHaveText(['circle #dot'])
    if (action === 'create') {
      page.once('dialog', dialog => dialog.accept(target))
      await page.locator('#layer_new').click()
    } else if (action === 'isolate') {
      const row = page.locator('#layerlist tr.layer').filter({ hasText: target })
      await row.locator('.layervis').click({ button: 'right' })
      await page.locator('#se-cmenu-layers-list').getByText('Show Only This Layer').click()
    } else {
      await page.locator('#layerlist .layername').getByText(target, { exact: true }).click()
    }
    await page.locator('#tools_rect').click()
    await dragOnCanvas(page, { x: 760, y: 600 }, { x: 840, y: 660 })

    const rect = page.locator('#svgcontent > g.layer', { hasText: target }).locator(':scope > rect')
    await expect(rect).toHaveCount(1)
    await page.locator('#tool_undo').click()
    await expect(rect).toHaveCount(0)
    await page.locator('#tool_redo').click()
    await expect(rect).toHaveCount(1)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(rect).toBeVisible()
    await expect(page.locator('#symbol > #dot')).toHaveCount(1)
    if (action === 'isolate') await expect(page.locator('#ink')).toHaveAttribute('display', 'none')
  })
}

test('duplicating a layer while editing a group copies its shapes as they are', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer" id="ink"><title>Ink</title>
      <g id="symbol"><circle id="dot" cx="195" cy="170" r="32"/></g>
      <rect id="faded" x="300" y="100" width="80" height="60" opacity="0.5"/>
      <rect id="solid" x="300" y="200" width="80" height="60"/>
    </g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#dot').dblclick()
  await expect(page.locator('#objectlist option')).toHaveText(['circle #dot'])
  page.once('dialog', dialog => dialog.accept('Copy'))
  await page.locator('#layer_moreopts').click()
  await page.locator('#se-cmenu-layers-more #se-dupe').click()
  await expect(page.locator('#layerlist td.layername')).toHaveText(['Copy', 'Ink'])

  const copy = page.locator('#svgcontent > g.layer', { hasText: 'Copy' })
  await expect(copy.locator(':scope > rect')).toHaveCount(2)
  await expect(copy.locator(':scope > rect').first()).toHaveAttribute('opacity', '0.5')
  await expect(copy.locator(':scope > rect').last()).not.toHaveAttribute('opacity', /./)
  await expect(copy.locator(':scope > rect').last()).not.toHaveCSS('pointer-events', 'none')
  await expect(page.locator('#faded')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#solid')).not.toHaveAttribute('opacity', /./)
})

test('deleting a layer while editing a group returns to the other layers', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer" id="paper"><title>Paper</title><rect id="sheet" x="300" y="100" width="80" height="60"/></g>
    <g class="layer" id="ink"><title>Ink</title>
      <g id="symbol"><circle id="dot" cx="195" cy="170" r="32"/></g>
      <rect id="note" x="300" y="200" width="80" height="60"/>
    </g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#dot').dblclick()
  await expect(page.locator('#objectlist option')).toHaveText(['circle #dot'])
  await page.locator('#layer_delete').click()
  await expect(page.locator('#layerlist td.layername')).toHaveText(['Paper'])
  await expect(page.locator('#paper')).not.toHaveAttribute('opacity', /./)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getCurrentGroup())).toBe(null)

  await page.locator('#tools_rect').click()
  await dragOnCanvas(page, { x: 760, y: 600 }, { x: 840, y: 660 })
  await expect(page.locator('#paper > rect')).toHaveCount(2)
  await page.locator('#tool_undo').click()
  await page.locator('#tool_undo').click()
  await expect(page.locator('#ink #dot')).toHaveCount(1)
  await expect(page.locator('#note')).not.toHaveCSS('pointer-events', 'none')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).not.toContain('opacity')
})

for (const editingGroup of [false, true]) {
  test(`drawing after undoing a new layer${editingGroup ? ' while editing a group' : ''}`, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const objects = await openObjectList(page, '<g id="group"><circle id="dot" cx="320" cy="240" r="30"/></g>')
    if (editingGroup) {
      await page.locator('#dot').dblclick()
      await expect(objects.locator('option')).toHaveText(['circle #dot'])
    }

    page.once('dialog', dialog => dialog.accept('Draft'))
    await page.locator('#layer_new').click()
    await expect(page.locator('#layerlist td.layername')).toHaveText(['Draft', 'Shapes'])
    await page.locator('#tool_undo').click()
    await page.locator('#tools_rect').click()
    await dragOnCanvas(page, { x: 760, y: 600 }, { x: 840, y: 660 })

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(page.locator('#layerlist td.layername')).toHaveText(['Shapes'])
    await expect(page.locator('#svgcontent > g > rect')).toHaveAttribute('width', '80')
    await expect(page.locator('#group > #dot')).toHaveCount(1)
    expect(errors).toEqual([])
  })
}

test('reorders adjacent objects in Layers even when they do not overlap', async ({ page }) => {
  const list = await openObjectList(page, `
    <rect id="back" x="60" y="80" width="80" height="80" fill="red"/>
    <circle id="middle" cx="230" cy="100" r="30"/>
    <rect id="front" x="60" y="80" width="80" height="80" fill="blue"/>
  `)
  const up = page.getByRole('button', { name: 'Bring Forward', exact: true })
  const down = page.getByRole('button', { name: 'Send Backward', exact: true })
  const order = () => list.locator('option').evaluateAll(options => options.map(o => o.value))
  const top = () => page.locator('#back').evaluate(el => {
    const { x, y } = el.getBoundingClientRect()
    return document.elementsFromPoint(x + 20, y + 20).find(node => node.parentNode?.classList?.contains('layer')).id
  })
  const history = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const initial = await history()
  await expect(up).toBeDisabled()
  await expect(down).toBeDisabled()
  await list.selectOption('back')
  await expect(down).toBeDisabled()
  const front = await list.locator('option').first().elementHandle()
  await up.click()
  expect(await front.evaluate(option => option.isConnected)).toBe(true)
  await expect(list.locator('option')).toHaveText(['rect #front', 'rect #back', 'circle #middle'])
  expect(await order()).toEqual(['front', 'back', 'middle'])
  await expect(list).toHaveValue('back')
  expect(await top()).toBe('front')
  await up.click()
  await expect(up).toBeDisabled()
  expect(await top()).toBe('back')
  expect(await history()).toBe(initial + 2)

  await page.locator('#tool_undo').click()
  expect(await order()).toEqual(['front', 'back', 'middle'])
  expect(await top()).toBe('front')
  await page.locator('#tool_redo').click()
  expect(await top()).toBe('back')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await order()).toEqual(['back', 'front', 'middle'])
  await list.selectOption('back')
  await down.click()
  expect(await order()).toEqual(['front', 'back', 'middle'])
  expect(await top()).toBe('front')
})

for (const [action, selected] of [['Bring Forward', 'back'], ['Send Backward', 'front']]) {
  test(`${action} keeps hidden siblings in their original slots`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await page.addStyleTag({ content: '#hidden { visibility: hidden }' })
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Shapes</title>
        <rect id="back" width="80" height="80"/>
        <rect id="omitted" width="80" height="80" display="none"/>
        <rect id="hidden" width="80" height="80"/>
        <rect id="front" width="80" height="80"/>
      </g>
    </svg>`)
    await page.locator('div#sidepanel_handle').click()
    const list = page.locator('#objectlist')
    const order = () => page.locator('#svgcontent .layer > rect').evaluateAll(nodes => nodes.map(node => node.id))
    const before = ['back', 'omitted', 'hidden', 'front']
    const after = ['front', 'omitted', 'hidden', 'back']
    expect(await order()).toEqual(before)
    await expect(list.locator('option')).toHaveText(['rect #front', 'rect #back'])
    await list.selectOption(selected)
    await page.getByRole('button', { name: action, exact: true }).click()
    expect(await order()).toEqual(after)
    await expect(list).toHaveValue(selected)
    await expect(list.locator('option')).toHaveText(['rect #back', 'rect #front'])
    await page.locator('#tool_undo').click()
    expect(await order()).toEqual(before)
    await page.locator('#tool_redo').click()
    expect(await order()).toEqual(after)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await order()).toEqual(after)
    await list.selectOption(selected)
    await page.locator(selected === 'back' ? '#object_down' : '#object_up').click()
    expect(await order()).toEqual(before)
  })
}

test('moving a linked shape keeps the link around it', async ({ page }) => {
  const list = await openObjectList(page, `
    <a id="link" href="drawing.svg"><rect id="shape" width="80" height="80"/></a>
    <circle id="dot" cx="120" cy="100" r="30"/>
  `)
  await list.selectOption('link')
  await expect(list).toHaveValue('link')
  await page.getByRole('button', { name: 'Bring Forward', exact: true }).click()
  await expect(page.locator('#dot + a[href="drawing.svg"] > #shape')).toHaveCount(1)
  await expect(list).toHaveValue('link')
  await page.locator('#tool_undo').click()
  await expect(page.locator('a[href="drawing.svg"] + #dot')).toHaveCount(1)
  await expect(page.locator('#link > #shape')).toHaveCount(1)
})

test('editing inside a link moves only the selected child', async ({ page }) => {
  const list = await openObjectList(page, `
    <a id="link" href="drawing.svg">
      <rect id="shape" width="80" height="80"/>
      <circle id="dot" cx="120" cy="100" r="30"/>
    </a>
    <rect id="outside" x="160" width="80" height="80"/>
  `)
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext('link'))
  await list.selectOption('shape')
  await expect(list).toHaveValue('shape')
  await page.getByRole('button', { name: 'Bring Forward', exact: true }).click()
  await expect(page.locator('#link > #dot + #shape')).toHaveCount(1)
  await expect(page.locator('#link + #outside')).toHaveCount(1)
  await expect(list).toHaveValue('shape')
})

const mergeDown = async (page, name) => {
  await page.locator('#layerlist td.layername').getByText(name, { exact: true }).click()
  await page.locator('#layer_moreopts').click()
  await page.locator('#se-cmenu-layers-more #se-merge-down').click()
}

for (const [first, markup] of [
  ['definitions', '<defs><linearGradient id="fade"><stop stop-color="red"/></linearGradient></defs>'],
  ['a title', '<title>My drawing</title>']
]) {
  test(`merging down the bottom layer keeps it when the drawing starts with ${first}`, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">${markup}
      <g class="layer"><title>Bottom</title><rect id="low" x="50" y="50" width="100" height="80"/></g>
      <g class="layer"><title>Top</title><rect id="high" x="200" y="50" width="100" height="80"/></g>
    </svg>`)
    await page.locator('div#sidepanel_handle').first().click()
    const undoSize = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
    const before = await undoSize()

    await mergeDown(page, 'Bottom')
    await expect(page.locator('#layerlist td.layername')).toHaveText(['Top', 'Bottom'])
    await expect(page.locator('#svgcontent > g > #low')).toBeVisible()
    expect(await undoSize()).toBe(before)

    await mergeDown(page, 'Top')
    await expect(page.locator('#layerlist td.layername')).toHaveText(['Bottom'])
    await expect(page.locator('#svgcontent > g > #low + #high')).toBeVisible()
    await page.locator('#high').click()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0]?.id)).toBe('high')
    await page.locator('#tool_undo').click()
    await expect(page.locator('#layerlist td.layername')).toHaveText(['Top', 'Bottom'])
    expect(errors).toEqual([])
  })
}

for (const merge of ['mergeLayer', 'mergeAllLayers']) {
  test(`${merge}() skips definitions between two layers`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer"><title>Bottom</title><rect id="low" x="50" y="50" width="100" height="80"/></g>
      <defs><linearGradient id="fade"><stop stop-color="red"/></linearGradient></defs>
      <g class="layer"><title>Top</title><rect id="high" x="200" y="50" width="100" height="80" fill="url(#fade)"/></g>
    </svg>`)
    await page.evaluate((merge) => window.svgEditor.svgCanvas[merge](), merge)
    await expect(page.locator('#low + #high')).toBeVisible()
    // The merged layer takes clicks
    await page.locator('#high').click({ trial: true, timeout: 5000 })
  })
}

test('finds layers without touching the drawing until a match is chosen', async ({ page }) => {
  await visitAndApproveStorage(page)
  const layers = Array.from({ length: 30 }, (_, i) =>
    `<g class="layer"><title>Item ${i}</title></g>`
  ).join('')
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Café [A] 日本語</title></g>
    ${layers}
    <g class="layer"><title>Café [A] front</title></g>
    <g class="layer"><title>Current</title>
      <rect id="shape" x="100" y="100" width="140" height="70" fill="green"/>
    </g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#layerlist .layername', { hasText: 'Current' }).click()
  await page.locator('#shape').click()
  const state = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    return {
      current: canvas.getCurrentDrawing().getCurrentLayerName(),
      selected: canvas.getSelectedElements()[0]?.id,
      history: canvas.undoMgr.getUndoStackSize(),
      svg: canvas.getSvgString()
    }
  })
  const initial = await state()
  expect(initial.selected).toBe('shape')
  const search = page.getByRole('searchbox', { name: 'Find layer' })
  const status = page.locator('#layer_search_status')
  await search.fill('cafe\u0301 [a]')
  await expect(status).toHaveText('1/2 · Café [A] front')
  await expect(page.locator('#layerlist .layername').last()).not.toBeInViewport()
  await search.press('ArrowDown')
  await expect(status).toHaveText('2/2 · Café [A] 日本語')
  await expect(page.locator('#layerlist .layer-match')).toBeInViewport()
  await search.press('ArrowDown')
  await expect(page.locator('#layerlist .layer-match')).toBeInViewport()
  await expect(status).toHaveText('1/2 · Café [A] front')
  await search.press('ArrowUp')
  await expect(page.locator('#layerlist .layer-match')).toBeInViewport()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(status).toBeEmpty()
  await expect(page.locator('#layerlist .layersel')).toBeInViewport()
  await search.fill('missing')
  await search.press('Enter')
  await expect(status).toHaveText('No matching layers')
  expect(await state()).toEqual(initial)

  await search.fill('日本語')
  await search.press('Enter')
  await expect(search).toHaveValue('')
  await expect(page.locator('#layerlist .layersel')).toHaveText('Café [A] 日本語')
  expect((await state()).current).toBe('Café [A] 日本語')
})

test('clears the search on mouse selection and when layers are rebuilt', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('div#sidepanel_handle').first().click()
  const search = page.getByRole('searchbox', { name: 'Find layer' })
  await search.fill('layer')
  await page.locator('#layerlist .layername').first().click()
  await expect(search).toHaveValue('')
  await search.fill('layer')
  page.once('dialog', dialog => dialog.accept('New name'))
  await page.locator('#layer_rename').click()
  await expect(search).toHaveValue('')
  await expect(page.locator('#layer_search_status')).toBeEmpty()
  await search.fill('new')
  await expect(page.locator('#layerlist .layer-match')).toHaveText('New name')
})

test('Enter in the layer search never submits an embedding form', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('div#sidepanel_handle').first().click()
  const search = page.getByRole('searchbox', { name: 'Find layer' })
  await search.evaluate(input => {
    const form = document.createElement('form')
    input.before(form)
    form.append(input)
    form.addEventListener('submit', event => {
      event.preventDefault()
      form.dataset.submitted = 'true'
    })
  })
  for (const query of ['', 'no such layer', 'layer']) {
    await search.fill(query)
    await search.press('Enter')
    await expect(page.locator('form[data-submitted]')).toHaveCount(0)
  }
  await search.fill('no such layer')
  await page.evaluate(async () => {
    const i18n = window.svgEditor.i18next
    i18n.addResourceBundle('fr', 'translation', {
      layers: { find: 'Rechercher un calque', find_help: 'Aide', no_match: 'Aucun calque trouvé' }
    })
    await i18n.changeLanguage('fr')
  })
  const translated = page.getByRole('searchbox', { name: 'Rechercher un calque' })
  await expect(translated).toHaveAttribute('placeholder', 'Rechercher un calque')
  await expect(translated).toHaveAttribute('title', 'Aide')
  await expect(page.locator('#layer_search_status')).toHaveText('Aucun calque trouvé')
})

test('Find Layer activates the exact duplicate title matched by the keyboard', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g class="layer" id="back"><title>Art</title><rect width="20" height="20"/></g>
    <g class="layer" id="front"><title>Art</title><circle r="10"/></g>
    <g class="layer" id="other"><title>Art (2)</title></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  const search = page.locator('#layer_search')
  const current = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayer().id)
  await search.fill('Art')
  await search.press('ArrowDown')
  await search.press('Enter')
  expect(await current()).toBe('front')
  await expect(page.locator('#layerlist .layersel .layername')).toHaveText('Art (3)')
  await search.fill('Art')
  await search.press('ArrowUp')
  await search.press('Enter')
  expect(await current()).toBe('back')
  await expect(page.locator('#layerlist .layersel .layername')).toHaveText('Art')
})

test('moving a linked shape to another layer keeps its link, transform and paint', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer" id="source"><title>Source</title>
      <a id="map" href="map.svg" transform="translate(20 10)" fill="red"><rect id="shape" x="80" y="80" width="100" height="60"/></a>
    </g>
    <g class="layer" id="destination"><title>Destination</title></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  await page.locator('#layerlist td.layername').getByText('Source', { exact: true }).click()
  await page.locator('#shape').click()
  await page.locator('#selLayerNames select').selectOption('Destination')
  await page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Ok', exact: true }).click()

  const check = async layer => {
    const link = page.locator(`#${layer} > #map`)
    await expect(link).toHaveAttribute('href', 'map.svg')
    await expect(link).toHaveAttribute('transform', 'translate(20 10)')
    await expect(link.locator('#shape')).toHaveCSS('fill', 'rgb(255, 0, 0)')
  }
  await check('destination')
  await page.locator('#tool_undo').click()
  await check('source')
  await page.locator('#tool_redo').click()
  await check('destination')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check('destination')
})

test('moving from inside a link leaves its other artwork on the source layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer" id="destination"><title>Destination</title></g>
    <g class="layer" id="source"><title>Source</title>
      <a id="map" href="map.svg"><rect id="shape" width="60" height="60"/><circle id="dot" cx="100" cy="80" r="20"/></a>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('map')
    canvas.selectOnly([document.getElementById('shape')])
    canvas.moveSelectedToLayer('Destination')
  })
  await expect(page.locator('#source > #map > #dot')).toHaveCount(1)
  await expect(page.locator('#destination > #shape')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  await expect(page.locator('#map > #shape + #dot')).toHaveCount(1)
})

test('moving all children of a link keeps them together through undo and redo', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer" id="target"><title>Target</title></g>
    <g class="layer" id="source"><title>Source</title>
      <a id="map" href="map.svg"><title>Map</title><rect id="shape" width="40" height="20"/><circle id="dot" cx="80" cy="40" r="10"/></a>
    </g>
  </svg>`)
  const states = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const where = () => document.querySelector('#map > #shape + #dot')?.parentNode.parentNode.id
    canvas.selectOnly([document.getElementById('shape'), document.getElementById('dot')])
    canvas.moveSelectedToLayer('Target')
    const moved = where()
    canvas.undoMgr.undo()
    const undone = where()
    canvas.undoMgr.redo()
    return [moved, undone, where()]
  })
  expect(states).toEqual(['target', 'source', 'target'])
})

test('a link with a group stays intact and needs no prompt on its own layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer" id="source"><title>Source</title>
      <a id="map" href="map.svg"><g transform="translate(10 20)" fill="red"><rect id="shape" width="40" height="20"/></g></a>
    </g>
    <g class="layer" id="target"><title>Target</title></g>
  </svg>`)
  const result = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const shape = document.getElementById('shape')
    canvas.setCurrentLayer('Target')
    canvas.selectOnly([shape])
    const before = canvas.undoMgr.getUndoStackSize()
    document.getElementById('selLayerNames').dispatchEvent(new CustomEvent('change', { detail: { value: 'Source' } }))
    await new Promise(resolve => requestAnimationFrame(resolve))
    return [canvas.getSelectedElements().includes(shape), canvas.undoMgr.getUndoStackSize() === before]
  })
  expect(result).toEqual([true, true])
  await expect(page.locator('se-elix-alert-dialog').getByRole('button', { name: 'Ok', exact: true })).toBeHidden()
  await page.evaluate(() => window.svgEditor.svgCanvas.moveSelectedToLayer('Target'))
  await expect(page.locator('#target > #map > g > #shape')).toHaveCSS('fill', 'rgb(255, 0, 0)')
})

test('Find Layer leaves the IME confirmation key to the input method', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g class="layer" id="back"><title>背景</title></g>
    <g class="layer" id="front"><title>Foreground</title></g>
  </svg>`)
  await page.locator('div#sidepanel_handle').first().click()
  const search = page.locator('#layer_search')
  await search.evaluate(input => {
    const form = document.createElement('form')
    input.before(form)
    form.append(input)
  })
  await search.fill('背景')
  const allowed = await search.evaluate(input => input.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key: 'Enter', keyCode: 229, isComposing: false
  })))
  expect(allowed).toBe(false)
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('背景')
  await expect(page.locator('#layerlist .layersel .layername')).toHaveText('Foreground')
  await search.press('Enter')
  await expect(page.locator('#layerlist .layersel .layername')).toHaveText('背景')
})
