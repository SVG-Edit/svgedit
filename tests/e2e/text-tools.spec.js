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

  test('redo brings back an added or removed text decoration', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <text id="decorated" x="200" y="200" text-decoration="overline">AB</text>
    </svg>`)
    const text = page.locator('#decorated')

    await text.click()
    await page.locator('#tool_text_decoration_underline').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline')
    await page.locator('#tool_redo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')

    await text.click()
    await page.locator('#tool_text_decoration_overline').click()
    await expect(text).toHaveAttribute('text-decoration', 'underline')
    await page.locator('#tool_undo').click()
    await expect(text).toHaveAttribute('text-decoration', 'overline underline')
    await page.locator('#tool_redo').click()
    await expect(text).toHaveAttribute('text-decoration', 'underline')
  })

  test('Shift+Tab from a group label keeps the artwork intact', async ({ page }) => {
    await setSvgSource(page, `<svg width="360" height="240" xmlns="http://www.w3.org/2000/svg">
      <g id="sky"><title>Sky</title><rect id="blue" x="60" y="60" width="80" height="50" fill="blue"/></g>
    </svg>`)
    const shape = page.locator('#blue')
    await shape.click()
    const label = page.locator('#g_title input')
    await expect(label).toHaveValue('Sky')
    await label.press('Shift+Tab')
    await expect(shape).toBeVisible()
    await expect(page.locator('#sky title')).toHaveText('Sky')
    await expect(label).not.toBeFocused()
    await expect(page.locator('#text')).not.toBeFocused()
    await page.keyboard.press('Tab')
    await expect(label).toBeFocused()
  })

  test('double-clicking text still puts the caret in the drawing', async ({ page }) => {
    await setSvgSource(page, `<svg width="360" height="240" xmlns="http://www.w3.org/2000/svg">
      <text id="word" x="50" y="100" font-size="34">Sky</text>
    </svg>`)
    const word = page.locator('#word')
    await word.dblclick()
    await page.keyboard.press('Home')
    await page.keyboard.type('Blue ')
    await expect(word).toHaveText('Blue Sky')
  })
})
