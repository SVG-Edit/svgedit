import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Tool selection', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('clicking the canvas blurs a dynamically added spin input', async ({ page }) => {
    await page.locator('.svg_editor').evaluate((editor) => {
      const spinInput = document.createElement('se-spin-input')
      spinInput.id = 'late-spin-input'
      editor.append(spinInput)
    })

    const input = page.locator('#late-spin-input').locator('input')
    await input.focus()
    await expect(input).toBeFocused()
    await page.locator('#svgcanvas').dispatchEvent('mousedown')
    await expect(input).not.toBeFocused()
  })

  test('adding percentage after connection still protects an unfinished edit', async ({ page }) => {
    await page.locator('.svg_editor').evaluate((editor) => {
      const spin = document.createElement('se-spin-input')
      spin.id = 'late-percentage'
      editor.append(spin)
    })
    const input = page.locator('#late-percentage input')
    await page.locator('#late-percentage').evaluate((spin) => {
      spin.setAttribute('percentage', '')
      spin.value = '80'
    })
    await expect(input).toHaveValue('80')
    await input.fill('')
    await input.press('Enter')
    await expect(input).toHaveValue('80')
  })

  test('editing opacity keeps invalid input out of the SVG', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer">
        <title>Layer 1</title>
        <rect id="svg_1" x="80" y="70" width="180" height="120" fill="blue" opacity="0.8"/>
      </g>
    </svg>`)
    const rect = page.locator('#svg_1')
    await rect.click()
    const input = page.locator('#opacity input')
    await expect(input).toHaveValue('80')

    await input.click()
    await input.selectText()
    await input.press('Backspace')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0.8')
    await expect(input).toHaveValue('80')

    await input.fill('.5')
    await expect(rect).toHaveAttribute('opacity', '0.8')
    await input.press('Tab')
    await expect(rect).toHaveAttribute('opacity', '0.005')

    await input.fill('50%')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0.5')

    await input.fill('0')
    await input.press('Enter')
    await expect(rect).toHaveAttribute('opacity', '0')
  })

  test('rectangle tool toggles pressed state', async ({ page }) => {
    const rectTool = page.locator('#tools_rect')
    await expect(rectTool).not.toHaveAttribute('pressed', /./)
    await rectTool.click()
    await expect(rectTool).toHaveAttribute('pressed', /./)
  })
})
