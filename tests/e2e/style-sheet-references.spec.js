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

for (const mode of ['open', 'import']) {
  test(`${mode} and reopen a gradient with a quoted ID and two filters`, async ({ page }) => {
    await visitAndApproveStorage(page)
    const pixels = await page.evaluate(async mode => {
      const canvas = window.svgEditor.svgCanvas
      const source = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">
        <defs>
          <style>.stripe { fill: url("#paint(1)") }</style>
          <linearGradient id="paint(1)"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
          <filter id="right" width="200%"><feOffset dx="10"/></filter>
          <filter id="down" height="200%"><feOffset dy="12"/></filter>
        </defs>
        <rect class="stripe" x="10" y="10" width="60" height="30" filter="url(#right) url(#down)"/>
      </svg>`
      if (mode === 'open') canvas.setSvgString(source)
      else canvas.importSvgString(source, true)
      const saved = canvas.getSvgString()
      canvas.clear()
      if (!canvas.setSvgString(saved)) throw new Error('Could not reopen the drawing')
      const image = new Image()
      image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
      await image.decode()
      const ctx = new OffscreenCanvas(120, 60).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]
      return [pixel(15, 30), pixel(30, 15), pixel(25, 30), pixel(75, 30)]
    }, mode)
    expect(pixels[0][3]).toBe(0)
    expect(pixels[1][3]).toBe(0)
    expect(pixels[2][0]).toBeGreaterThan(200)
    expect(pixels[3][2]).toBeGreaterThan(200)
  })
}

test('import decodes local paint URLs once in attributes and style sheets', async ({ page }) => {
  await visitAndApproveStorage(page)
  const colors = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
      <defs>
        <linearGradient id="ink_a"><stop stop-color="red"/></linearGradient>
        <linearGradient id="ink%5Fa"><stop stop-color="blue"/></linearGradient>
      </defs>
      <style>.stripe { fill: url(#ink%255Fa) }</style>
      <rect width="40" height="40" fill="url(#ink%5Fa)"/>
      <rect class="stripe" x="40" width="40" height="40"/>
    </svg>`, true)
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = new OffscreenCanvas(80, 40).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [20, 60].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
  })
  expect(colors).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]])
})
