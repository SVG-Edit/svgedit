import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the layer name comes from its own title, even when an earlier shape has a tooltip', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer" id="cities">
      <circle cx="60" cy="60" r="20"><title>Paris</title></circle>
      <title>Capitals</title>
    </g>
  </svg>`)
  const label = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())
  expect(await label()).toBe('Capitals')
  await page.evaluate(() => window.svgEditor.svgCanvas.renameCurrentLayer('Europe'))
  await page.locator('#tool_undo').click()
  expect(await label()).toBe('Capitals')
  await expect(page.locator('#cities circle title')).toHaveText('Paris')
})

test('renaming a layer with no title leaves the name of the drawing inside it alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer"><title>Layer 1</title></g>
    <g class="layer" id="water">
      <path d="M0 50H200" stroke="blue"><title>Seine</title></path>
    </g>
  </svg>`)
  const label = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayerName())
  expect(await label()).toBe('Layer 2')
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.renameCurrentLayer('Rivers'))).toBe(true)
  await expect(page.locator('#water > title')).toHaveText('Rivers')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#water > title')).toHaveCount(0)
  expect(await label()).toBe('Layer 2')
  await page.locator('#tool_redo').click()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await label()).toBe('Rivers')
  await expect(page.locator('#water path title')).toHaveText('Seine')
})

test('layer labels are plain text in the group navigation links', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer"><title>Roads &amp; paths &lt;east&gt;</title>
      <g id="route"><rect id="marker" x="10" y="10" width="80" height="60"/></g>
    </g>
  </svg>`)
  await page.locator('#marker').dblclick()
  const link = page.locator('#cur_context_panel a[data-root]')
  await expect(link).toHaveText('Roads & paths <east>')
  await expect(link.locator('*')).toHaveCount(0)
  await link.click()
  await expect(page.locator('#cur_context_panel')).toBeHidden()
})

test('language changes and rejected names leave the layer alone, undo stays on it', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer" id="first"><circle r="25"/></g>
    <g class="layer"><title>Foreground</title></g>
  </svg>`)
  const active = () => page.evaluate(() => window.svgEditor.svgCanvas.getCurrentDrawing().getCurrentLayer().id)
  const state = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setCurrentLayer('Layer 1')
    window.svgEditor.setLang('fr')
    const drawing = canvas.getCurrentDrawing()
    return [canvas.renameCurrentLayer(''), drawing.hasLayer('Layer 1'), drawing.hasLayer('')]
  })
  expect(state).toEqual([false, true, false])
  await expect(page.locator('#first > title')).toHaveCount(0)
  await page.evaluate(() => window.svgEditor.svgCanvas.renameCurrentLayer('Artwork'))
  await page.locator('#tool_undo').click()
  expect(await active()).toBe('first')
  await page.locator('#tool_redo').click()
  expect(await active()).toBe('first')
  await expect(page.locator('#first > title')).toHaveText('Artwork')
})

test('rejecting a duplicate layer name preserves selection by name and undo history', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
    <g class="layer" id="roads"><title>Roads</title></g>
    <g class="layer" id="towns"><circle r="20"><title>Paris</title></circle></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const drawing = canvas.getCurrentDrawing()
    const before = canvas.undoMgr.getUndoStackSize()
    const renamed = canvas.renameCurrentLayer('Roads')
    const current = drawing.getCurrentLayerName()
    canvas.setCurrentLayer('Roads')
    return { renamed, current, roads: drawing.getCurrentLayer().id, steps: canvas.undoMgr.getUndoStackSize() - before }
  })
  expect(result).toEqual({ renamed: false, current: 'Layer 1', roads: 'roads', steps: 0 })
  await expect(page.locator('#towns > title')).toHaveCount(0)
  await expect(page.locator('#towns circle title')).toHaveText('Paris')
})
