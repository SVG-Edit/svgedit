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

test('extension texts are in English when the editor does not have the language', async ({ page }) => {
  await page.goto('/index.html?lang=pt&extensions=ext-helloworld&storagePrompt=false')
  await page.waitForFunction(() => window.svgEditor?.isReady)
  for (const [id, title] of [
    ['tool_connect', 'Connect two objects'],
    ['tool_eyedropper', 'Eye Dropper Tool'],
    ['view_grid', 'Show/Hide Grid'],
    ['hello_world', "Say 'Hello World'"],
    ['tool_layerView', 'Enable/Disable Layer View'],
    ['ext-panning', 'Panning'],
    ['tools_polygon', 'Polygone/Star Tool'],
    ['tool_shapelib', 'Shape library']
  ]) {
    await expect(page.locator('#' + id).getByTitle(title)).not.toHaveCount(0)
  }
  await expect(page.locator('#tool_save')).toContainText('Save SVG')
})

test('a setting turned off in the URL stays off', async ({ page }) => {
  await page.goto('/index.html?showRulers=false&noDefaultExtensions=false')
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await expect(page.locator('#ruler_x, #ruler_y')).toHaveCount(2)
  await expect(page.locator('#ruler_x')).toBeHidden()
  await expect(page.locator('#ruler_y')).toBeHidden()
  await expect(page.locator('#view_grid')).toHaveCount(1)
})
