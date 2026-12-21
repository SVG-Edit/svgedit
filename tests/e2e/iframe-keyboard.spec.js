import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

test('clicking a shape in an iframe gives the editor keyboard focus', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.route('**/embedded-editor', route => route.fulfill({
    contentType: 'text/html',
    body: '<input aria-label="Host input"><iframe title="Editor" style="width: 1000px; height: 600px"></iframe>'
  }))
  await page.goto('/embedded-editor')

  const hostInput = page.getByRole('textbox', { name: 'Host input' })
  await hostInput.focus()
  await page.locator('iframe').evaluate(frame => { frame.src = '/index.html' })
  const iframe = page.frameLocator('iframe')
  await expect(iframe.locator('#tool_source')).toBeVisible()
  await expect(hostInput).toBeFocused()
  await iframe.locator('#tool_source').click()
  await iframe.locator('#svg_source_textarea').fill(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect id="embedded-shape" x="100" y="100" width="100" height="60" fill="red"/></svg>'
  )
  await iframe.locator('#tool_source_save').click()

  await hostInput.focus()
  await expect(hostInput).toBeFocused()
  const shape = iframe.locator('#embedded-shape')
  await shape.click()
  await expect(iframe.locator('#tool_delete')).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(shape).toHaveCount(0)
})
