import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const selected = (page) => page.evaluate(() =>
  window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id).sort())

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <rect id="first" x="50" y="50" width="60" height="60"/>
      <rect id="hidden" display="none" x="150" y="50" width="60" height="60"/>
      <circle id="last" cx="300" cy="80" r="30"/>
    </g>
  </svg>`)
  await expect(page.locator('#last')).toHaveCount(1)
  await page.locator('#tool_select').click()
})

test('select all leaves hidden shapes alone', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+a')
  await expect.poll(() => selected(page)).toEqual(['first', 'last'])
  await page.keyboard.press('Delete')
  await expect(page.locator('#first')).toHaveCount(0)
  await expect(page.locator('#hidden')).toHaveCount(1)
})

test('select all selects nothing in a hidden layer', async ({ page }) => {
  await page.locator('#first').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.setLayerVisibility('Layer 1', false))
  await page.keyboard.press('ControlOrMeta+a')
  await expect.poll(() => selected(page)).toEqual([])
  await page.keyboard.press('Delete')
  await expect(page.locator('#svgcontent .layer > :not(title)')).toHaveCount(3)
})

test('select all reports only the new selection', async ({ page }) => {
  await page.locator('#first').click()
  const reported = await page.evaluate(() => {
    const { svgCanvas } = window.svgEditor
    const counts = []
    const report = svgCanvas.bind('selected', (win, elems) => counts.push(elems.filter(Boolean).length))
    svgCanvas.selectAllInCurrentLayer()
    svgCanvas.bind('selected', report)
    return counts
  })
  expect(reported).toEqual([2])
})
