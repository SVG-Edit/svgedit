import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer" id="back" opacity="0.4">
      <title>Back</title>
      <rect x="50" y="50" width="50" height="50" fill="#ff0000" />
    </g>
    <g class="layer" id="front">
      <title>Front</title>
      <rect x="150" y="50" width="50" height="50" fill="#0000ff" />
    </g>
    <g class="layer" id="hidden" opacity="0">
      <title>Hidden</title>
      <rect x="250" y="50" width="50" height="50" fill="#00ff00" />
    </g>
  </svg>`)
  await page.evaluate(() => window.svgEditor.layersPanel.toggleSidePanel(true))
})

test('moving the pointer over a layer name keeps the layer opacity', async ({ page }) => {
  await page.locator('#layerlist td.layername', { hasText: 'Front' }).hover()
  await page.mouse.move(400, 300)

  await expect(page.locator('#back')).toHaveAttribute('opacity', '0.4')
  await expect(page.locator('#front')).not.toHaveAttribute('opacity')
})

test('clicking a layer fades the others until the pointer leaves', async ({ page }) => {
  const front = page.locator('#layerlist td.layername', { hasText: 'Front' })
  await front.click()
  await front.click()
  await expect(page.locator('#back')).toHaveCSS('opacity', '0.2')
  await expect(page.locator('#front')).toHaveCSS('opacity', '1')
  await expect(page.locator('#hidden')).toHaveCSS('opacity', '0')
  // The fade must not be saved
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(saved.match(/ opacity="[^"]*"/g)).toEqual([' opacity="0.4"', ' opacity="0"'])

  await page.mouse.move(400, 300)
  await expect(page.locator('#back')).toHaveCSS('opacity', '0.4')
  await expect(page.locator('#front')).toHaveCSS('opacity', '1')
})

test('refreshing the panel restores faded layers', async ({ page }) => {
  await page.locator('#layerlist td.layername', { hasText: 'Front' }).click()
  await page.evaluate(() => window.svgEditor.layersPanel.populateLayers())

  await expect(page.locator('#back')).toHaveCSS('opacity', '0.4')
})

test('editing a group dims a layer with percentage opacity and restores it on exit', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer" id="reference" opacity="25%"><title>Reference</title><circle r="10"/></g>
    <g class="layer"><title>Art</title><g id="group"><rect width="20" height="20"/></g></g>
  </svg>`)
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const layer = document.getElementById('reference')
    const drawing = canvas.getCurrentDrawing()
    const before = drawing.getLayerOpacity('Reference')
    canvas.setContext('group')
    const faded = Number(getComputedStyle(layer).opacity)
    const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
    const exported = saved.getElementById('reference').getAttribute('opacity')
    canvas.leaveContext()
    return [before, faded, exported, layer.getAttribute('opacity')]
  })
  expect(result).toEqual([0.25, 0.0825, '25%', '25%'])
})

test('group editing respects inline layer opacity and its priority', async ({ page }) => {
  const result = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const layer = document.getElementById('back')
    layer.style.setProperty('opacity', '25%', 'important')
    const drawing = canvas.getCurrentDrawing()
    const before = drawing.getLayerOpacity('Back')
    canvas.setContext('front')
    const faded = Number(getComputedStyle(layer).opacity)
    canvas.leaveContext()
    const restored = Number(getComputedStyle(layer).opacity)
    drawing.setLayerOpacity('Back', 0.7)
    return [before, faded, restored, Number(getComputedStyle(layer).opacity),
      layer.style.getPropertyPriority('opacity'), layer.getAttribute('opacity')]
  })
  expect(result).toEqual([0.25, 0.0825, 0.25, 0.7, 'important', '0.4'])
})

test('editing a group dims siblings styled by a style sheet without saving the fade', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>#reference { opacity: 25% !important }</style>
    <g class="layer" id="reference" opacity="0.6"><title>Reference</title><circle r="10"/></g>
    <g class="layer"><title>Art</title><g id="group"><rect width="20" height="20"/></g></g>
  </svg>`)
  const values = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const layer = document.getElementById('reference')
    const opacity = () => Number(getComputedStyle(layer).opacity)
    const before = opacity()
    canvas.setContext('group')
    const faded = opacity()
    const saved = new DOMParser().parseFromString(canvas.getSvgString(), 'image/svg+xml')
    const copy = saved.getElementById('reference')
    canvas.leaveContext()
    return [before, faded, copy.getAttribute('opacity'), copy.style.opacity, opacity(), layer.style.opacity]
  })
  expect(values).toEqual([0.25, 0.0825, '0.6', '', 0.25, ''])
})

test('temporary group dimming overrides animated opacity and stays out of part exports', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <g class="layer" id="reference"><title>Reference</title><circle r="10"/></g>
    <g class="layer"><title>Art</title><g id="group"><rect width="20" height="20"/></g></g>
  </svg>`)
  await page.addStyleTag({ content: '@keyframes dim { from, to { opacity: 0.5 } } #reference { animation: dim 1s infinite }' })
  const layer = page.locator('#reference')
  await expect(layer).toHaveCSS('opacity', '0.5')
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext('group'))
  await expect(layer).toHaveCSS('opacity', '0.165')
  const exported = await layer.evaluate(el => {
    const xml = window.svgEditor.svgCanvas.getSvgFragment([el])
    const copy = new DOMParser().parseFromString(xml, 'image/svg+xml').getElementById('reference')
    return [copy.getAttribute('opacity'), copy.style.opacity]
  })
  expect(exported).toEqual([null, ''])
  await page.evaluate(() => window.svgEditor.svgCanvas.leaveContext())
  await expect(layer).toHaveCSS('opacity', '0.5')
})

test('group editing works with imported opacity in a live SVG style sheet', async ({ page }) => {
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    const rules = encodeURIComponent('#back { opacity: 0.5 !important }')
    style.textContent = `@import url("data:text/css,${rules}");`
    canvas.getSvgContent().prepend(style)
    const group = document.createElementNS(style.namespaceURI, 'g')
    group.id = 'editing'
    document.getElementById('front').append(group)
  })
  const layer = page.locator('#back')
  await expect(layer).toHaveCSS('opacity', '0.5')
  await page.evaluate(() => window.svgEditor.svgCanvas.setContext('editing'))
  await expect(layer).toHaveCSS('opacity', '0.165')
  await page.evaluate(() => window.svgEditor.svgCanvas.leaveContext())
  await expect(layer).toHaveCSS('opacity', '0.5')
})

test('layer highlighting dims important opacity without replacing a filter', async ({ page }) => {
  const back = page.locator('#back')
  await back.evaluate(el => {
    el.style.cssText = 'opacity: 0.4 !important; filter: blur(1px) !important'
    const style = document.createElementNS(el.namespaceURI, 'style')
    style.textContent = '#back + #front { fill: red }'
    el.before(style)
  })
  const original = await back.getAttribute('style')
  await page.locator('#layerlist td.layername', { hasText: 'Front' }).click()
  await expect(back).toHaveCSS('filter', 'blur(1px)')
  await expect(back).toHaveCSS('opacity', '0.2')
  const saved = await back.evaluate(layer => window.svgEditor.svgCanvas.getSvgFragment([layer]))
  expect(saved).toContain('blur(1px)')
  expect(saved).not.toContain('opacity(0.5)')
  expect(saved).toContain('opacity: 0.4')
  await expect(back).toHaveAttribute('style', original)
  await page.locator('#layerlist td.layername', { hasText: 'Front' }).click()
  await expect(back).toHaveCSS('opacity', '0.2')
  const svg = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  expect(svg).toContain('opacity: 0.4')
  await expect(back).toHaveAttribute('style', original)
})
