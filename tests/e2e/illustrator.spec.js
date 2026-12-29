import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

// Illustrator can save a drawing twice: in its own format, behind an element
// that asks for an Illustrator extension, and as the SVG that others show.
const illustratorFile = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
  <!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">
]>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:i="&ns_ai;"
  width="200px" height="200px" viewBox="0 0 200 200" xml:space="preserve">
<switch>
  <foreignObject requiredExtensions="&ns_ai;" x="0" y="0" width="1" height="1">
    <i:pgfRef xlink:href="#adobe_illustrator_pgf"></i:pgfRef>
  </foreignObject>
  <g i:extraneous="self"><rect id="art" x="20" y="30" width="100" height="50" style="fill:#008080;"/></g>
</switch>
<i:pgf id="adobe_illustrator_pgf">AAAA</i:pgf>
</svg>`

const getSource = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())

const getColor = (page, source, x, y) => page.evaluate(async ([source, x, y]) => {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
  await image.decode()
  const context = new OffscreenCanvas(200, 200).getContext('2d')
  context.drawImage(image, 0, 0)
  return [...context.getImageData(x, y, 1, 1).data]
}, [source, x, y])

test.describe('Conditions of a switch', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('a drawing from Illustrator is shown', async ({ page }) => {
    await setSvgSource(page, illustratorFile)
    const box = await page.locator('#art').boundingBox()
    expect(box?.width).toBeCloseTo(100, 0)
    expect(box?.height).toBeCloseTo(50, 0)

    await setSvgSource(page, await getSource(page))
    expect((await page.locator('#art').boundingBox())?.width).toBeCloseTo(100, 0)
  })

  test('the same child is shown after saving', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
      <defs><rect id="red" width="80" height="80" fill="#ff0000"/></defs>
      <switch>
        <rect requiredExtensions="http://example.com/unknown" width="80" height="80" fill="#ff0000"/>
        <rect width="80" height="80" fill="#008000"/>
      </switch>
      <switch>
        <use systemLanguage="zz" href="#red" x="100"/>
        <rect x="100" width="80" height="80" fill="#008000"/>
      </switch>
    </svg>`)
    const saved = await getSource(page)
    expect(await getColor(page, saved, 40, 40)).toEqual([0, 128, 0, 255])
    expect(await getColor(page, saved, 140, 40)).toEqual([0, 128, 0, 255])
  })
})
