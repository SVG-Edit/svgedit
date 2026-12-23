import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

// As in icon sets such as Feather: the shapes take their paint from the root
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
  color="#ff0000" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/></svg>`

const paint = shape => shape.evaluate(element => {
  const { fill, stroke, strokeWidth, strokeLinecap } = getComputedStyle(element)
  return { fill, stroke, strokeWidth, strokeLinecap }
})
const expected = { fill: 'none', stroke: 'rgb(255, 0, 0)', strokeWidth: '2px', strokeLinecap: 'round' }

test('an opened icon keeps the paint of its root element', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, icon)
  expect(await paint(page.locator('#svgcontent circle'))).toEqual(expected)

  await page.locator('#tool_source').click()
  await expect(page.locator('#svg_source_textarea')).toHaveValue(/<svg (?=[^>]*color="#ff0000")(?=[^>]*stroke="currentColor")[^>]*fill="none"/)
})

test('an imported icon keeps the paint of its root element', async ({ page }) => {
  await visitAndApproveStorage(page)
  await openMainMenu(page)
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  await (await chooser).setFiles({ name: 'icon.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(icon) })

  const shape = page.locator('#svgcontent symbol circle')
  await expect(shape).toHaveCount(1)
  expect(await paint(shape)).toEqual(expected)
})
