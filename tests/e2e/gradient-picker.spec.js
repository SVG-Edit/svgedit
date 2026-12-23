import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const shared of [false, true]) {
  test(`the fill picker previews both ends of a ${shared ? 'shared' : 'single-user'} linear gradient`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="100" y1="0" x2="300" y2="0">
        <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
      </linearGradient></defs>
      <g class="layer"><title>Layer 1</title><rect id="painted" x="100" y="50" width="200" height="100" fill="url(#fade)"/>
        ${shared ? '<rect x="125" y="160" width="150" height="20" fill="url(#fade)"/>' : ''}</g>
    </svg>`)
    await page.locator('#painted').click()
    await page.locator('#fill_color #picker').click()
    const preview = page.locator('#fill_color .jGraduate_GradContainer svg')
    await expect(preview).toBeVisible()

    const [left, right] = await preview.evaluate(async svg => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      return [0.15, 0.85].map(fraction => Array.from(ctx.getImageData(Math.round(image.width * fraction), Math.round(image.height * 0.4), 1, 1).data))
    })
    expect(left[3]).toBe(255)
    expect(right[3]).toBe(255)
    expect(left[0]).toBeGreaterThan(190)
    expect(left[2]).toBeLessThan(70)
    expect(right[0]).toBeLessThan(70)
    expect(right[2]).toBeGreaterThan(190)
    if (shared) {
      await expect(page.locator('#fill_color input[id$="_jGraduate_x1"]')).toHaveValue('0')
      await expect(page.locator('#fill_color input[id$="_jGraduate_x2"]')).toHaveValue('1')
    }
  })
}
