import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const symbol of [false, true]) {
  test(`font variants survive ${symbol ? 'unlinking' : 'ungrouping'}, undo, redo and reopening`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const drawing = symbol
      ? `<defs><symbol id="tile" font-variant="normal"><text x="20" y="40">Label</text></symbol></defs>
        <use id="instance" href="#tile" style="font-variant-caps:small-caps"/>`
      : `<defs><style>#instance {font-variant-caps:small-caps} #child {font-variant-caps:normal}</style></defs>
        <g id="instance"><text id="child" x="20" y="40">First</text><text x="20" y="80">Second</text></g>`
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>${drawing}</g></svg>`)
    const variants = () => page.locator('#svgcontent .layer text').evaluateAll(
      nodes => nodes.map(node => getComputedStyle(node).fontVariantCaps)
    )
    const expected = symbol ? ['normal'] : ['normal', 'small-caps']
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('instance')], true)
      svgCanvas.ungroupSelectedElement()
    })
    await expect(page.locator('#instance')).toHaveCount(0)
    expect(await variants()).toEqual(expected)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#instance')).toHaveCount(1)
    await page.locator('#tool_redo').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    expect(await variants()).toEqual(expected)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    expect(await variants()).toEqual(expected)
  })
}

test('a font shorthand resets earlier kerning and font settings when opening and saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100">
    <style>#label { font-feature-settings: 'kern' 0 !important }</style>
    <text id="label" x="10" y="50" style="font-kerning:none; font-feature-settings:'kern' 0; font-variation-settings:'wght' 900; font:40px serif!important">AVATAR</text>
  </svg>`)
  const check = async () => {
    const settings = await page.locator('#svgcontent #label').evaluate(node => {
      const { fontKerning, fontFeatureSettings, fontVariationSettings } = getComputedStyle(node)
      return [fontKerning, fontFeatureSettings, fontVariationSettings]
    })
    expect(settings).toEqual(['auto', 'normal', 'normal'])
  }
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
