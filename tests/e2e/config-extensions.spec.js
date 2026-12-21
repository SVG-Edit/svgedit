import { test, expect } from './fixtures.js'

test('loads an explicit extension once alongside the defaults', async ({ page }) => {
  await page.goto('/index.html?extensions=ext-helloworld,ext-helloworld,ext-grid,ext-unknown')
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await expect(page.locator('#hello_world')).toHaveCount(1)
  const extensions = await page.evaluate(() => window.svgEditor.configObj.curConfig.extensions)
  expect(extensions.filter(name => name === 'ext-grid')).toHaveLength(1)
  expect(extensions).not.toContain('ext-unknown')
  expect(extensions).toContain('ext-connector')
})
