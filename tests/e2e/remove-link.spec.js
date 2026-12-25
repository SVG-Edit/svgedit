import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('remove a link', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  // The linked artwork is at 60,60 and 80 wide and high
  const removeLink = async (page) => {
    await clickDrawing(page, 100, 100)
    await expect(page.locator('#link_url')).toHaveValue('https://example.com')
    await page.locator('#link_url').fill('')
    await page.locator('#link_url').press('Tab')
    await expect(page.locator('#svgcontent a')).toHaveCount(0)
  }

  test('keeps an instance of a symbol', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <defs><symbol id="icon" viewBox="0 0 10 10"><rect width="10" height="10" fill="orange"/></symbol></defs>
      <g class="layer"><title>Layer 1</title>
        <a href="https://example.com"><use id="instance" href="#icon" x="60" y="60" width="80" height="80"/></a>
      </g>
    </svg>`)
    const instance = page.locator('#svgcontent .layer > use#instance')
    await removeLink(page)
    await expect(instance).toHaveAttribute('href', '#icon')
    await expect(instance).toHaveAttribute('width', '80')

    await page.locator('#tool_undo').click()
    await expect(page.locator('#svgcontent a > use#instance')).toHaveAttribute('href', '#icon')

    await page.locator('#tool_redo').click()
    await expect(instance).toHaveAttribute('href', '#icon')
  })

  test('keeps a group', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>
        <a href="https://example.com"><g id="group"><rect id="shape" x="60" y="60" width="80" height="80"/></g></a>
      </g>
    </svg>`)
    await removeLink(page)
    await expect(page.locator('#svgcontent .layer > g#group > rect#shape')).toHaveCount(1)
  })
})
