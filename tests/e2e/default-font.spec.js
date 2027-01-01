import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('text without a font of its own looks the same as in a browser', async ({ page }) => {
  await visitAndApproveStorage(page)
  // The page around the editor can be in a right-to-left language
  await page.evaluate(() => { document.documentElement.dir = 'rtl' })
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <text id="plain" x="50" y="50">Hello world</text>
      <text id="relative" x="50" y="100" font-size="2em">Hello world</text>
      <text id="styled" x="50" y="150" font-family="monospace" font-size="20">Hello world</text>
      <foreignObject id="box" x="50" y="200" width="200" height="50">
        <p xmlns="http://www.w3.org/1999/xhtml">Hello world</p>
      </foreignObject>
    </g>
  </svg>`)
  await expect(page.locator('#plain')).toHaveCount(1)

  const drawn = await page.evaluate(async () => {
    const styles = root => ['#plain', '#relative', '#styled', '#box p'].map(selector => {
      const { direction, fontFamily, fontSize, textAlign } = getComputedStyle(root.querySelector(selector))
      return { selector, direction, fontFamily, fontSize, textAlign }
    })
    // The saved drawing, opened on a page of its own
    const frame = document.createElement('iframe')
    frame.srcdoc = window.svgEditor.svgCanvas.getSvgString()
    const loaded = new Promise(resolve => { frame.onload = resolve })
    document.body.append(frame)
    await loaded
    return { editor: styles(document), browser: styles(frame.contentDocument) }
  })
  expect(drawn.editor).toEqual(drawn.browser)
  expect(drawn.editor[0].fontSize).toBe('16px')
})

test('a font on the root of the drawing still applies', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" font-size="30">
    <g class="layer"><title>Layer 1</title><text id="plain" x="50" y="50">Hello world</text></g>
  </svg>`)
  await expect(page.locator('#plain')).toHaveCSS('font-size', '30px')
})
