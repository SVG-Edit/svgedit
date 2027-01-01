import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('saving keeps a nested SVG when the drawing uses a shape and gradient inside it', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
    <defs>
      <svg id="library" width="200" height="140">
        <g><rect id="tile" width="40" height="35" fill="teal"/></g>
        <linearGradient id="sky"><stop stop-color="red"/><stop offset="1" stop-color="red"/></linearGradient>
      </svg>
      <svg id="spare" width="20" height="20">
        <rect id="internal" width="8" height="8"/><use href="#internal" x="10"/>
      </svg>
    </defs>
    <use id="copy" href="#tile" x="20" y="40"/>
    <rect id="painted" x="100" y="40" width="50" height="50" fill="url(#sky)"/>
  </svg>`)
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).toContain('id="tile"')
  expect(saved).toContain('id="sky"')
  expect(saved).not.toContain('id="spare"')
  const pixels = await page.evaluate(async source => {
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(source)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [30, 110].map(x => [...ctx.getImageData(x, 50, 1, 1).data])
  }, saved)
  expect(pixels).toEqual([[0, 128, 128, 255], [255, 0, 0, 255]])
  await setSvgSource(page, saved)
  expect(await page.locator('#copy').evaluate(el => el.getBBox().width)).toBe(40)
})

test('saving keeps nested SVGs referenced by accessible names and descriptions', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
    <defs>
      <rect id="tile" width="40" height="35"/>
      <svg id="labels" width="100" height="80"><title id="caption">Station</title></svg>
      <svg id="details" width="100" height="80"><desc id="detail">North entrance</desc></svg>
      <svg id="spare" width="100" height="80" aria-labelledby="internal"><title id="internal">Spare</title></svg>
    </defs>
    <use id="copy" href="#tile" role="img" aria-labelledby="prefix  caption" aria-describedby="detail">
      <title id="prefix">Map</title>
    </use>
  </svg>`)
  const check = async () => {
    const copy = page.locator('#copy')
    await expect(copy).toHaveAccessibleName('Map Station')
    await expect(copy).toHaveAccessibleDescription('North entrance')
  }
  await check()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).not.toContain('id="spare"')
  await setSvgSource(page, saved)
  await check()
})

test('saving retains a nested SVG containing reusable source symbols', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
    <defs><svg id="icons" width="100" height="80"><symbol id="icon"><rect width="26" height="20"/></symbol></svg></defs>
  </svg>`)
  await page.evaluate(() => window.svgEditor.svgCanvas.removeUnusedDefElems())
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved).toContain('id="icons"')
  expect(saved).toContain('id="icon"')
  await setSvgSource(page, saved)
  await expect(page.locator('#svgcontent #icons #icon')).toHaveCount(1)
})
