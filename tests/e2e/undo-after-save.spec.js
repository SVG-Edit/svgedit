import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Looking at the source prepares the drawing as saving does: it drops gradients,
// filters and symbols that nothing uses at that moment.
const viewSource = async page => {
  await page.locator('#tool_source').click()
  const source = page.locator('#svg_source_textarea')
  await expect(source).toBeVisible()
  const text = await source.inputValue()
  await page.locator('#tool_source_cancel').click()
  return text
}

test('undo brings back a deleted shape with its gradient and blur after a save', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <defs>
      <linearGradient id="grad"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="2"/></filter>
    </defs>
    <rect id="shape" x="100" y="100" width="200" height="150" fill="url(#grad)" filter="url(#blur)"/>
  </svg>`)

  await page.locator('#shape').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('#shape')).toHaveCount(0)
  expect(await viewSource(page)).not.toContain('linearGradient')

  await page.locator('#tool_undo').click()
  await expect(page.locator('#shape')).toHaveCount(1)
  await expect(page.locator('#svgcontent #grad')).toHaveCount(1)
  await expect(page.locator('#svgcontent #blur')).toHaveCount(1)
  const source = await viewSource(page)
  expect(source).toContain('linearGradient id="grad"')
  expect(source).toContain('filter id="blur"')
  expect(errors).toEqual([])
})
