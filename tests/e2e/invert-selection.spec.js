import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240">
    <g class="layer"><title>Background</title><rect width="20" height="20"/></g>
    <g class="layer"><title>Artwork</title>
      <rect id="plain" x="30" y="30" width="40" height="40"/>
      <a href="drawing.svg"><circle id="linked" cx="110" cy="50" r="20"/></a>
      <rect id="hidden" width="40" height="40" display="none"/>
      <rect id="invisible" width="40" height="40" visibility="hidden"/>
      <g id="pair"><rect id="leftRect" x="30" y="110" width="40" height="40"/>
        <rect id="rightRect" x="100" y="110" width="40" height="40"/></g>
    </g>
  </svg>`)
})

const selection = page => page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean).map(el => el.id).sort())

test('Shift+A inverts the visible layer selection without editing the drawing', async ({ page }) => {
  await page.locator('#plain').click()
  const history = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
  const before = await history()
  await page.keyboard.press('Shift+a')
  expect(await selection(page)).toEqual(['linked', 'pair'])
  await page.keyboard.press('Shift+a')
  expect(await selection(page)).toEqual(['plain'])
  expect(await history()).toBe(before)
})

test('inversion inside a group handles empty and full selections', async ({ page }) => {
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('pair')
    canvas.clearSelection()
    canvas.invertSelection()
  })
  expect(await selection(page)).toEqual(['leftRect', 'rightRect'])
  await page.evaluate(() => window.svgEditor.svgCanvas.invertSelection())
  expect(await selection(page)).toEqual([])
  await page.locator('#leftRect').click()
  await page.keyboard.press('Shift+a')
  expect(await selection(page)).toEqual(['rightRect'])
})
