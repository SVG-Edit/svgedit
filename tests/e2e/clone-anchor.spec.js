import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('linked clone stays clickable and inherits its paint', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect x="20" y="20" width="60" height="60" fill="blue"/>
      <a href="drawing.svg" fill="red"><rect x="20" y="20" width="60" height="60"/></a>
    </g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectAllInCurrentLayer())
  await page.locator('#tool_clone_multi').click()
  const state = () => page.locator('#svgcontent .layer rect').evaluateAll(rects =>
    rects.map(rect => [rect.closest('a')?.getAttribute('href') || '', getComputedStyle(rect).fill]))
  const original = [['', 'rgb(0, 0, 255)'], ['drawing.svg', 'rgb(255, 0, 0)']]
  expect(await state()).toEqual([...original, ...original])
  await page.locator('#tool_undo').click()
  expect(await state()).toEqual(original)
  await page.locator('#tool_redo').click()
  expect(await state()).toEqual([...original, ...original])
})

test('cloning inside a link does not nest a second link', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <a id="link" href="drawing.svg"><rect id="box" width="40" height="40"/></a>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('link')
    canvas.selectOnly([document.getElementById('box')])
    canvas.cloneSelectedElements(10, 10)
  })
  await expect(page.locator('#link > rect')).toHaveCount(2)
  await expect(page.locator('#link a')).toHaveCount(0)
})
