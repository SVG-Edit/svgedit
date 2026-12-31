import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('print and dark mode styles still depend on the medium after opening and saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.emulateMedia({ media: 'screen', colorScheme: 'light' })
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <style media="print">.printOnly { fill: red }</style>
    <style media="(prefers-color-scheme: dark)">.darkOnly { fill: blue }</style>
    <g class="layer"><title>Layer 1</title>
      <rect class="printOnly" width="50" height="50"/>
      <rect class="darkOnly" x="60" width="50" height="50"/>
    </g>
  </svg>`)

  const colors = () => page.locator('#svgcontent rect').evaluateAll(rects => rects.map(rect => getComputedStyle(rect).fill))
  const black = 'rgb(0, 0, 0)'
  expect(await colors()).toEqual([black, black])
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await colors()).toEqual([black, black])
  await page.emulateMedia({ media: 'print' })
  await expect.poll(colors).toEqual(['rgb(255, 0, 0)', black])
  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' })
  await expect.poll(colors).toEqual([black, 'rgb(0, 0, 255)'])
})
