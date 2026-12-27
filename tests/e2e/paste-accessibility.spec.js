import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('pasted artwork keeps its own title and description after the original is deleted', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="icon" role="img" aria-labelledby="name" aria-describedby="description">
        <title id="name">Bus stop</title><desc id="description">Routes 3 and 7</desc>
        <rect width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('icon')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    const saved = canvas.getSvgString()
    canvas.clear()
    if (!canvas.setSvgString(saved)) throw new Error('Failed to reopen pasted artwork')
  })
  const copy = page.locator('#svgcontent g[role="img"]')
  await expect(copy).toHaveCount(1)
  expect(await copy.getAttribute('aria-labelledby')).toBe(await copy.locator('title').getAttribute('id'))
  expect(await copy.getAttribute('aria-describedby')).toBe(await copy.locator('desc').getAttribute('id'))
  await expect(copy).toHaveAccessibleName('Bus stop')
  await expect(copy).toHaveAccessibleDescription('Routes 3 and 7')
})
