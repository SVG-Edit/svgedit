import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('a pasted group keeps its own ID selectors when the original is removed', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="logo">
        <style>#logo > #fff { fill: #fff; stroke: navy }</style>
        <rect id="fff" x="20" y="20" width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  const shape = page.locator('#svgcontent .layer rect')
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const logo = document.getElementById('logo')
    canvas.selectOnly([logo])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([logo])
    canvas.deleteSelectedElements()
  })
  await expect(shape).toHaveCount(1)
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 0, 128)')
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await visitAndApproveStorage(page)
  await setSvgSource(page, saved)
  await expect(shape).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 0, 128)')
})

test('exact href and id selectors still style a pasted link after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">' +
    '<g id="logo"><style>#logo > a[href="#stop"] > rect[id="tile"] { fill: red; stroke: navy }</style>' +
    '<a href="#stop"><rect id="tile" width="40" height="40"/></a>' +
    '<circle id="stop" cx="120" cy="30" r="10"/></g></svg>')
  const saved = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('logo')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const tile = page.locator('#svgcontent a > rect')
  await expect(tile).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(tile).toHaveCSS('stroke', 'rgb(0, 0, 128)')
})

test('pasted URLs and accessibility IDs with the same spelling keep distinct targets', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">
    <g class="layer"><title>Art</title>
      <g id="sign" role="img" aria-labelledby="ink%5Ffill">
        <title id="ink%5Ffill">Station</title>
        <defs>
          <linearGradient id="ink_fill"><stop stop-color="red"/></linearGradient>
          <filter id="soft_edge"><feGaussianBlur stdDeviation="2"/></filter>
        </defs>
        <rect x="20" y="20" width="60" height="40" fill="url(#ink%5Ffill)" filter="url(#soft%5Fedge)"/>
      </g>
    </g>
  </svg>`)
  const saved = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const sign = canvas.getElement('sign')
    canvas.selectOnly([sign])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([sign])
    canvas.deleteSelectedElements()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const copy = page.locator('#svgcontent g[role="img"]')
  await expect(copy).toHaveAccessibleName('Station')
  const targets = await copy.evaluate(group => {
    const rect = group.querySelector('rect')
    return ['fill', 'filter'].map(name => {
      const id = rect.getAttribute(name)?.slice(5, -1)
      return group.ownerSVGElement.getElementById(id)?.localName
    })
  })
  expect(targets).toEqual(['linearGradient', 'filter'])
})
