import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const multiple of [false, true]) {
  test(`grouping keeps a titled link around ${multiple ? 'both shapes' : 'its shape'}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg width="420" height="180" xmlns="http://www.w3.org/2000/svg">
      <g class="layer" id="art"><title>Art</title>
        <a id="map" href="map.svg" transform="translate(130 30)" fill="red">
          <title>Map details</title>
          <rect id="town" width="60" height="50"/>
          ${multiple ? '<circle id="pin" cx="20" cy="20" r="10"/>' : ''}
        </a>
        <rect id="key" x="220" y="50" width="40" height="50"/>
      </g>
    </svg>`)
    const town = page.locator('#town')
    const before = await town.boundingBox()
    await page.evaluate(() => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([...document.querySelectorAll('#art rect, #art circle')])
      canvas.groupSelectedElements()
    })
    const check = async () => {
      await expect(page.locator('#art > g > #map[href="map.svg"] + #key')).toHaveCount(1)
      await expect(page.locator('#map > title')).toHaveText('Map details')
      await expect(page.locator('#map > #town, #map > #pin')).toHaveCount(multiple ? 2 : 1)
      await expect(town).toHaveCSS('fill', 'rgb(255, 0, 0)')
      expect(await town.boundingBox()).toEqual(before)
    }
    await check()
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
    await expect(page.locator('#art > #map + #key')).toHaveCount(1)
    await expect(page.locator('#map > #town')).toHaveCount(1)
    await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
    await check()
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await check()
  })
}
