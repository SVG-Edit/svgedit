import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('embedded lists keep numbering, direction and individual item values', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <foreignObject width="320" height="200">
      <ol xmlns="http://www.w3.org/1999/xhtml" start="6" type="A" reversed="">
        <li>Check audio</li><li value="3">Open doors</li><li>Start show</li>
      </ol>
      <input xmlns="http://www.w3.org/1999/xhtml" type="checkbox" checked="" disabled=""/>
    </foreignObject>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  const numbering = await page.locator('#svgcontent foreignObject ol').evaluate(list => [
    list.start, list.type, list.reversed, list.children[1].value
  ])
  expect(numbering).toEqual([6, 'A', true, 3])
  const check = page.locator('#svgcontent foreignObject input')
  await expect(check).toBeChecked()
  await expect(check).toBeDisabled()
})
