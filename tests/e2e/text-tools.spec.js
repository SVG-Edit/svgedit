import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Text tools', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('reopening SVG source keeps inline text and spacing unchanged', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <text id="formula" x="40" y="40">H<tspan dy="3">2</tspan>O</text>
      <text id="sumLabel" x="40" y="80" xml:space="preserve"><tspan>A</tspan><tspan>  +  </tspan><tspan>B</tspan></text>
    </svg>`)

    for (let i = 0; i < 2; i++) {
      await page.locator('#tool_source').click()
      await page.locator('#tool_source_save').click()
      expect(await page.locator('#formula').textContent()).toBe('H2O')
      const label = page.locator('#sumLabel')
      expect(await label.textContent()).toBe('A  +  B')
      await expect(label).toHaveAttribute('xml:space', 'preserve')
      expect(await label.evaluate(el => el.getNumberOfChars())).toBe(7)
    }
  })

  test('creates and styles text', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <g class="layer">
        <title>Layer 1</title>
        <text id="svg_1" x="200" y="200">AB</text>
      </g>
    </svg>`)

    const firstText = page.locator('#svg_1')
    await expect(firstText).toBeVisible()

    await firstText.click()
    await page.locator('#tool_clone').click()
    await expect(page.locator('#svg_2')).toBeVisible()

    await firstText.click()
    await page.locator('#tool_bold').click()
    await page.locator('#tool_italic').click()
  })
})
