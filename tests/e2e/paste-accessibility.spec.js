import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('pasted artwork keeps its own title and description after the original is deleted', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="icon" role="img" aria-labelledby="__proto__" aria-describedby="description">
        <title id="__proto__">Bus stop</title><desc id="description">Routes 3 and 7</desc>
        <rect width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    const original = document.getElementById('icon')
    canvas.selectOnly([original])
    canvas.copySelectedElements()
    await canvas.pasteElements('in_place')
    canvas.selectOnly([original])
    canvas.deleteSelectedElements()
    const saved = canvas.getSvgString()
    canvas.clear()
    if (!canvas.setSvgString(saved)) throw new Error('Failed to reopen pasted artwork')
  })
  const copy = page.locator('#svgcontent g[role="img"]')
  await expect(copy).toHaveCount(1)
  expect(await copy.getAttribute('aria-labelledby')).toBe(await copy.locator('title').getAttribute('id'))
  expect(await copy.getAttribute('aria-describedby')).toBe(await copy.locator('desc').getAttribute('id'))
  await expect(copy).toHaveAccessibleName('Bus stop')
  await expect(copy).toHaveAccessibleDescription('Routes 3 and 7')
})

test('a cloned icon refers to the title in its own group', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <g id="icon" role="img" aria-labelledby="caption">
        <title id="caption">Bus stop</title><rect width="40" height="40"/>
      </g>
    </g>
  </svg>`)
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const icon = document.getElementById('icon')
    canvas.selectOnly([icon])
    canvas.cloneSelectedElements(30, 10)
    canvas.selectOnly([icon])
    canvas.deleteSelectedElements()
  })
  const copy = page.locator('#svgcontent g[role="img"]')
  expect(await copy.getAttribute('aria-labelledby')).toBe(await copy.locator('title').getAttribute('id'))
  await expect(copy).toHaveAccessibleName('Bus stop')
})

test('a paste into a new drawing keeps external labels separate from existing IDs', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <text id="caption" x="20" y="90">Bus stop</text>
      <rect id="icon" width="40" height="40" role="img" aria-labelledby="caption"/>
    </g>
  </svg>`)
  await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('icon')])
    canvas.copySelectedElements()
    canvas.clear()
    canvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><text id="caption" x="10" y="90">Train</text></svg>')
    await canvas.pasteElements('in_place')
  })
  await expect(page.locator('#svgcontent #caption')).toHaveText('Train')
  const icon = page.locator('#svgcontent rect[role="img"]')
  await expect(icon).toHaveAccessibleName('Bus stop')
  expect(await icon.getAttribute('aria-labelledby')).not.toBe('caption')
})

test('a duplicated layer keeps sibling labels and descriptions after reopening', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer"><title>Art</title>
      <rect width="40" height="40" role="img" aria-labelledby="caption" aria-describedby="route"/>
      <text id="caption" x="10" y="90">Bus stop</text>
      <text id="route" x="10" y="120">Route 7</text>
    </g>
  </svg>`)
  const saved = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.cloneLayer('Copy')
    canvas.setCurrentLayer('Art')
    canvas.deleteCurrentLayer()
    return canvas.getSvgString()
  })
  await setSvgSource(page, saved)
  const icon = page.locator('#svgcontent rect[role="img"]')
  await expect(icon).toHaveAccessibleName('Bus stop')
  await expect(icon).toHaveAccessibleDescription('Route 7')
})
