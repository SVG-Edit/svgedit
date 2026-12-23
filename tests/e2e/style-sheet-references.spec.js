import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('saving keeps a gradient that only a style sheet uses', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <style>.cls-1{fill:url(#linear-gradient);}</style>
      <linearGradient id="linear-gradient"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>
    </defs>
    <path class="cls-1" d="M10 10H90V90H10z"/>
  </svg>`)

  // The source is what would be saved
  await page.locator('#tool_source').click()
  const source = page.locator('#svg_source_textarea')
  await expect(source).toHaveValue(/linearGradient id="linear-gradient"/)
  await page.locator('#tool_source_cancel').click()
  await expect(page.locator('#svgcontent #linear-gradient')).toHaveCount(1)
})
