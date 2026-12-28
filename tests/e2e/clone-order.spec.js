import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('cloning a selection keeps a linked shape above the shape behind it', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Layer 1</title>
      <rect x="20" y="20" width="60" height="60" fill="blue"/>
      <a href="drawing.svg"><rect x="20" y="20" width="60" height="60" fill="red"/></a>
    </g>
  </svg>`)

  const colors = () => page.locator('#svgcontent .layer rect').evaluateAll(rects =>
    rects.map(rect => rect.getAttribute('fill'))
  )
  await page.evaluate(() => window.svgEditor.svgCanvas.selectAllInCurrentLayer())
  await page.locator('#tool_clone_multi').click()
  expect(await colors()).toEqual(['blue', 'red', 'blue', 'red'])
  await page.locator('#tool_undo').click()
  expect(await colors()).toEqual(['blue', 'red'])
  await page.locator('#tool_redo').click()
  expect(await colors()).toEqual(['blue', 'red', 'blue', 'red'])
})
