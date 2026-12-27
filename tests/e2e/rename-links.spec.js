import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a renamed local destination stays linked through history and reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Artwork</title>
      <rect id="stop" x="20" y="20" width="40" height="40"/>
      <a id="jump" href="#stop"><circle cx="120" cy="40" r="15"/></a>
      <a id="encodedJump" href="#%73top"><circle cx="190" cy="40" r="15"/></a>
      <a id="elsewhere" href="map.svg#stop"><circle cx="250" cy="40" r="15"/></a>
    </g>
  </svg>`)
  const links = () => page.locator('#svgcontent a').evaluateAll(links => links.map(el => el.getAttribute('href')))
  const before = ['#stop', '#%73top', 'map.svg#stop']
  const after = ['#station', '#station', 'map.svg#stop']
  expect(await links()).toEqual(before)
  await page.locator('#stop').click()
  const input = page.locator('#elem_id input')
  await input.fill('station')
  await input.press('Enter')
  expect(await links()).toEqual(after)
  await page.locator('#tool_undo').click()
  expect(await links()).toEqual(before)
  await page.locator('#tool_redo').click()
  expect(await links()).toEqual(after)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  expect(await links()).toEqual(after)
})
