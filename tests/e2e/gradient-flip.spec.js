import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('flipping a shape also flips a gradient without coordinates', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="gradient">
        <stop offset="0" stop-color="#ff0000" />
        <stop offset="1" stop-color="#0000ff" />
      </linearGradient>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <rect id="shape" x="100" y="100" width="50" height="50" fill="url(#gradient)" />
    </g>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#tool_flip_h').click()

  const flipped = page.locator('#svgcontent linearGradient:not(#gradient)')
  await expect(page.locator('#shape')).toHaveAttribute('fill', `url(#${await flipped.getAttribute('id')})`)
  await expect(flipped).toHaveAttribute('x1', '100%')
  await expect(flipped).toHaveAttribute('x2', '0%')
})
