import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('opening and saving keep spaces and line breaks in embedded HTML', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <foreignObject width="320" height="200">
      <div xmlns="http://www.w3.org/1999/xhtml">
        <p>Order <span>one</span> <span>two</span> now</p>
        <pre>  line one\n  <span>line two</span>  </pre>
      </div>
    </foreignObject>
  </svg>`)

  const readText = () => page.locator('#svgcontent foreignObject p, #svgcontent foreignObject pre').allTextContents()
  const expected = ['Order one two now', '  line one\n  line two  ']
  expect(await readText()).toEqual(expected)

  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await page.reload()
  await setSvgSource(page, saved)
  expect(await readText()).toEqual(expected)
})
