import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async page => {
  await openMainMenu(page)
  await page.locator('#tool_docprops').click()
  await expect(page.locator('#canvas_width')).toBeVisible()
}
const close = async (page, button) => {
  await page.locator(button).click()
  await expect(page.locator('#canvas_width')).toBeHidden()
  // The menu closes a moment later, and a click before that doesn't open it again
  await expect(page.locator('#tool_docprops')).toBeHidden()
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

test('the document properties panel contains its floated fields', async ({ page }) => {
  await open(page)
  const panel = await page.locator('#svg_docprops_container').boundingBox()
  const fields = await page.locator('#svg_docprops_docprops').boundingBox()
  expect(panel).not.toBeNull()
  expect(fields).not.toBeNull()
  expect(panel.y + panel.height).toBeGreaterThanOrEqual(fields.y + fields.height)
  await close(page, '#tool_docprops_cancel')
})

test('leaving fit-to-content restores the dimensions entered before choosing it', async ({ page }) => {
  await open(page)
  const preset = page.locator('#resolution')
  const width = page.locator('#canvas_width')
  const height = page.locator('#canvas_height')
  await width.fill('825.5')
  await height.fill('300')
  await preset.selectOption('content')
  await expect(width).toBeDisabled()
  await preset.selectOption({ index: 0 })
  await expect(width).toBeEditable()
  await expect(height).toBeEditable()
  await expect(width).toHaveValue('825.5')
  await expect(height).toHaveValue('300')
  await close(page, '#tool_docprops_save')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getResolution())).toMatchObject({ w: 825.5, h: 300 })
})

test('a failed fit on an empty page keeps manual dimensions for the next attempt', async ({ page }) => {
  await open(page)
  const preset = page.locator('#resolution')
  await page.locator('#canvas_width').fill('825.5')
  await page.locator('#canvas_height').fill('300')
  await preset.selectOption('content')
  await page.locator('#tool_docprops_save').click()
  await page.locator('se-elix-alert-dialog button').click()
  await preset.selectOption('content')
  await preset.selectOption({ index: 0 })
  await expect(page.locator('#canvas_width')).toHaveValue('825.5')
  await expect(page.locator('#canvas_height')).toHaveValue('300')
  await close(page, '#tool_docprops_save')
})

test('HD and square presets replace fit-to-content and save the chosen size', async ({ page }) => {
  await open(page)
  const preset = page.locator('#resolution')
  await preset.selectOption('content')
  for (const [width, height] of [[1920, 1080], [1080, 1080], [1080, 1920]]) {
    await preset.selectOption(`${width}x${height}`)
    await expect(page.locator('#canvas_width')).toBeEditable()
    await expect(page.locator('#canvas_height')).toBeEditable()
    await expect(page.locator('#canvas_width')).toHaveValue(String(width))
    await expect(page.locator('#canvas_height')).toHaveValue(String(height))
  }
  await close(page, '#tool_docprops_save')
  const size = () => page.evaluate(() => {
    const { w, h } = window.svgEditor.svgCanvas.getResolution()
    return [w, h]
  })
  expect(await size()).toEqual([1080, 1920])
  await page.locator('#tool_undo').click()
  expect(await size()).toEqual([640, 480])
  await page.locator('#tool_redo').click()
  expect(await size()).toEqual([1080, 1920])
})

test('the document properties keep how pictures are saved', async ({ page }) => {
  const saved = () => page.evaluate(() => window.svgEditor.configObj.pref('img_save'))
  await open(page)
  await expect(page.locator('#image_embed')).toBeChecked()
  await page.locator('#image_ref').check()
  await close(page, '#tool_docprops_save')
  expect(await saved()).toBe('ref')

  await open(page)
  await expect(page.locator('#image_ref')).toBeChecked()
  await page.locator('#image_embed').check()
  await close(page, '#tool_docprops_save')
  expect(await saved()).toBe('embed')
})

test('the document properties forget changes that were cancelled', async ({ page }) => {
  await open(page)
  await page.locator('#canvas_title').fill('Other')
  await page.locator('#canvas_description').fill('Discard this')
  await page.locator('#canvas_width').fill('999')
  await page.locator('#image_ref').check()
  await close(page, '#tool_docprops_cancel')

  await open(page)
  await expect(page.locator('#canvas_title')).toHaveValue('')
  await expect(page.locator('#canvas_description')).toHaveValue('')
  await expect(page.locator('#canvas_width')).toHaveValue('640')
  await expect(page.locator('#image_embed')).toBeChecked()

  await page.locator('#resolution').selectOption('content')
  await close(page, '#tool_docprops_cancel')
  await open(page)
  await expect(page.locator('#canvas_width')).toHaveValue('640')
  await expect(page.locator('#canvas_height')).toHaveValue('480')
})

test('the document properties mark the size that is not valid', async ({ page }) => {
  await open(page)
  await page.locator('#canvas_title').fill('Other')
  await page.locator('#canvas_height').fill('tall')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('label.error')).toHaveCount(1)
  await expect(page.locator('label.error #canvas_height')).toBeVisible()

  // After Cancel nothing is left of it, also not the title
  await page.locator('se-elix-alert-dialog button').click()
  await close(page, '#tool_docprops_cancel')
  await open(page)
  await expect(page.locator('label.error')).toHaveCount(0)
  await expect(page.locator('#canvas_title')).toHaveValue('')
  await expect(page.locator('#canvas_height')).toHaveValue('480')
})

test('the description survives saving and reopening without changing shape descriptions', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <title>Park</title><desc id="summary">Trail map</desc>
    <rect id="entry" width="40" height="10"><desc>Entrance</desc></rect>
  </svg>`)
  const field = page.locator('#canvas_description')
  const summary = page.locator('#svgcontent > desc')
  const text = 'North & south trails\n<bridge> near the lake'
  await open(page)
  await expect(field).toHaveValue('Trail map')
  await field.fill(text)
  await close(page, '#tool_docprops_save')
  await expect(summary).toHaveText(text)
  await page.locator('#tool_undo').click()
  await expect(summary).toHaveText('Trail map')
  await page.locator('#tool_redo').click()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await expect(summary).toHaveAttribute('id', 'summary')
  await expect(page.locator('#entry desc')).toHaveText('Entrance')
  await open(page)
  await expect(field).toHaveValue(text)
  await field.fill('')
  await close(page, '#tool_docprops_save')
  await expect(summary).toHaveCount(0)
  await expect(page.locator('#entry desc')).toHaveText('Entrance')
})

test('rejects invalid dimensions before changing the drawing', async ({ page }) => {
  await open(page)
  const width = page.locator('#canvas_width')
  const height = page.locator('#canvas_height')
  await page.locator('#canvas_title').fill('Resize')
  await width.fill('-2cm')
  await height.fill('')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('label.error')).toHaveCount(2)
  await page.locator('se-elix-alert-dialog button').click()
  await width.fill('0')
  await height.fill('2in')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('label.error #canvas_width')).toBeVisible()
  await page.locator('se-elix-alert-dialog button').click()
  const state = () => page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const { w, h } = canvas.getResolution()
    return [w, h, canvas.getDocumentTitle()]
  })
  expect(await state()).toEqual([640, 480, ''])
  await width.fill('0x480')
  await page.locator('#tool_docprops_save').click()
  await expect(page.locator('label.error #canvas_width')).toBeVisible()
  await page.locator('se-elix-alert-dialog button').click()
  expect(await state()).toEqual([640, 480, ''])
  await width.fill('1in')
  await close(page, '#tool_docprops_save')
  expect(await state()).toEqual([96, 192, 'Resize'])
})

test('fitting a subpixel shape keeps a usable page and includes its far edge', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
    <rect id="thin" x="10" y="20" width="0.25" height="25.25"/>
  </svg>`)
  const sizes = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const size = () => {
      const { w, h } = canvas.getResolution()
      return [w, h]
    }
    canvas.setResolution('fit')
    const fitted = size()
    canvas.undoMgr.undo()
    const undone = size()
    canvas.undoMgr.redo()
    return [fitted, undone, size()]
  })
  expect(sizes).toEqual([[1, 26], [100, 100], [1, 26]])
})

test('editing the title in inches preserves the exact page size', async ({ page }) => {
  await openMainMenu(page)
  await page.locator('#tool_editor_prefs').click()
  await page.locator('#base_unit').selectOption('in')
  await page.locator('#tool_prefs_save').click()
  await expect(page.locator('#tool_editor_prefs')).toBeHidden()
  await open(page)
  await expect(page.locator('#canvas_width')).toHaveValue(/in$/)
  await page.locator('#canvas_title').fill('Map')
  await close(page, '#tool_docprops_save')
  const size = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const { w, h } = canvas.getResolution()
    return [w, h, canvas.getDocumentTitle()]
  })
  expect(size).toEqual([640, 480, 'Map'])
})

test('replacing a formatted description removes only references to lost descendants', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" aria-describedby="summary detail">
    <desc id="summary"><tspan id="detail">London</tspan></desc>
    <rect id="park" width="20" height="20" aria-labelledby="detail" />
  </svg>`)
  const read = () => page.locator('#svgcontent').evaluate(root => [
    root.getAttribute('aria-describedby'), root.querySelector('#park').getAttribute('aria-labelledby'),
    root.querySelector('#summary').textContent, root.querySelector('#detail')?.textContent ?? null
  ])
  const before = ['summary detail', 'detail', 'London', 'London']
  const after = ['summary', null, 'New map', null]
  expect(await read()).toEqual(before)
  await page.evaluate(() => window.svgEditor.svgCanvas.setDocumentDescription('New map'))
  expect(await read()).toEqual(after)
  await page.locator('#tool_undo').click()
  expect(await read()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await read()).toEqual(after)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await read()).toEqual(after)
})
