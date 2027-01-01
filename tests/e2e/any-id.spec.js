import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('IDs that are not valid in a CSS selector', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const id of ['1icon', 'layer:icon', 'icon.small']) {
    test(`opens and edits a drawing with the ID ${id}`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <defs>
          <symbol id="${id}" viewBox="0 0 10 10"><rect width="10" height="10" fill="teal"/></symbol>
          <linearGradient id="${id}-paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
        </defs>
        <g class="layer"><title>Layer 1</title>
          <use id="instance" href="#${id}" x="20" y="20"/>
          <rect id="painted" x="100" y="20" width="60" height="40" fill="url(#${id}-paint)"/>
          <rect id="${id}-shape" x="200" y="20" width="60" height="40" fill="green"/>
        </g>
      </svg>`)
      await expect(page.locator('#instance')).toHaveCount(1)

      const shape = page.locator(`#svgcontent [id="${id}-shape"]`)
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.locator('#painted').click()
      await page.locator('#tool_flip_h').click()
      // The gradient is flipped along with the shape, as a copy
      await expect(page.locator('#painted')).toHaveAttribute('fill', /url/)
      await expect(page.locator('#painted')).not.toHaveAttribute('fill', `url(#${id}-paint)`)

      await shape.click()
      await page.evaluate(() => window.svgEditor.svgCanvas.setBlur(3, true))
      await expect(shape).toHaveAttribute('filter', /url/)
      await page.locator('#tool_topath').click()
      await expect(page.locator(`#svgcontent path[id="${id}-shape"]`)).toHaveCount(1)
      expect(errors).toEqual([])
    })
  }
})
