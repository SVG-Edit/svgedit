import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const target = '<rect id="painted" x="250" y="50" width="80" height="60" fill="red" stroke="blue" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'
const source = '<rect id="sample" x="50" y="50" width="80" height="60"/>'
const wrap = content => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <g class="layer"><title>Layer 1</title>${content}${target}</g>
</svg>`
const look = locator => locator.evaluate(elem => {
  const { opacity, fill, fillOpacity, stroke, strokeOpacity, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin } = getComputedStyle(elem)
  return { opacity, fill, fillOpacity, stroke, strokeOpacity, strokeWidth, strokeDasharray, strokeLinecap, strokeLinejoin }
})

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

for (const [name, content] of Object.entries({
  'that takes its look from a group': `<g fill="lime" fill-opacity="0.5" stroke="black" stroke-width="3" stroke-linejoin="bevel">${source}</g>`,
  'that has no attributes of its own': source,
  'with a calculated stroke width': source.replace('<rect', '<rect stroke="black" stroke-width="calc(2% + 4px)"'),
  'styled by a style sheet': '<style>.lined { fill: lime; stroke: black; stroke-width: 3px; stroke-dasharray: 8px 4px; opacity: 0.5 }</style>' +
    source.replace('<rect', '<rect class="lined" fill="red" stroke="none"'),
  'filled with the current color of its group': `<g color="lime">${source.replace('<rect', '<rect fill="currentColor"')}</g>`,
  'in a group with a gradient': `<defs><linearGradient id="fade2px"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
    <g fill="url(#fade2px)">${source}</g>`
})) {
  test(`the eyedropper copies the look of a shape ${name}`, async ({ page }) => {
    await setSvgSource(page, wrap(content))
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    const expected = await look(page.locator('#sample'))

    await page.locator('#tool_eyedropper').click()
    await page.locator('#painted').click()

    expect(await look(page.locator('#painted'))).toEqual(expected)
  })
}

test('the eyedropper gives a solid outline to a shape in a dashed group', async ({ page }) => {
  await setSvgSource(page, wrap(source.replace('<rect', '<rect stroke="black"')).replace(target, `<g stroke-dasharray="10">${target.replace('<rect', '<rect stroke-dasharray="4"')}</g>`))
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))

  await page.locator('#tool_eyedropper').click()
  await page.locator('#painted').click()

  await expect(page.locator('#painted')).toHaveCSS('stroke-dasharray', 'none')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#painted')).toHaveAttribute('stroke-dasharray', '4')
})

test('the eyedropper copies the paint of the drawing, not of the wireframe view', async ({ page }) => {
  await setSvgSource(page, wrap(source.replace('<rect', '<rect fill="lime"')))
  const expected = await look(page.locator('#sample'))
  await page.locator('#tool_wireframe').click()
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))

  await page.locator('#tool_eyedropper').click()
  await page.locator('#painted').click({ position: { x: 1, y: 30 } })
  await page.locator('#tool_wireframe').click()

  expect(await look(page.locator('#painted'))).toEqual(expected)
})

test('the eyedropper colors the arrowhead of a line and can be undone right away', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer"><title>Layer 1</title>
      <line id="line" x1="50" y1="200" x2="150" y2="200" stroke="#ff0000" stroke-width="8"/>
      <rect id="sample" x="250" y="50" width="80" height="60" fill="#0000ff" stroke="#00ff00" stroke-width="4"/>
    </g>
  </svg>`)
  await expect(page.locator('#line')).toHaveCount(1)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('line')], true))
  await page.locator('#end_marker_list_opts').click()
  await page.locator('#mkr_end_rightarrow').click()
  const arrow = page.locator('#mkr_end_line path')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
  await page.evaluate(() => {
    const { svgCanvas, topPanel } = window.svgEditor
    svgCanvas.clearSelection()
    svgCanvas.undoMgr.resetUndoStack()
    topPanel.updateContextPanel()
  })
  await expect(page.locator('#tool_undo')).toHaveJSProperty('disabled', true)

  await page.locator('#tool_eyedropper').click()
  await page.locator('#sample').click()
  await page.locator('#line').click({ force: true })
  await expect(page.locator('#line')).toHaveAttribute('stroke', '#00ff00')
  await expect(arrow).toHaveAttribute('fill', '#00ff00')
  await expect(arrow).toHaveAttribute('stroke', '#00ff00')

  // A second click changes nothing, so there is still one step to undo
  await page.locator('#line').click({ force: true })
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())).toBe(1)

  await expect(page.locator('#tool_undo')).toHaveJSProperty('disabled', false)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#line')).toHaveAttribute('stroke', '#ff0000')
  await expect(arrow).toHaveAttribute('fill', '#ff0000')
})

for (const offset of ['-5', '0']) {
  test(`the eyedropper applies a dash offset of ${offset} and restores the old position on undo`, async ({ page }) => {
    const sample = `<g stroke="black" stroke-dasharray="12 8" stroke-dashoffset="${offset}">${source}</g>`
    await setSvgSource(page, wrap(sample).replace(target, target.replace('<rect', '<rect stroke-dashoffset="7"')))
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    const painted = page.locator('#painted')
    await page.locator('#tool_eyedropper').click()
    await painted.click()
    const position = () => painted.evaluate(el => getComputedStyle(el).strokeDashoffset)
    expect(await position()).toBe(offset + 'px')
    await page.locator('#tool_undo').click()
    await expect(painted).toHaveAttribute('stroke-dashoffset', '7')
    await page.locator('#tool_redo').click()
    expect(await position()).toBe(offset + 'px')
  })
}

test('dash position overrides CSS and undo restores the target style', async ({ page }) => {
  const sample = `<g stroke="black" stroke-dasharray="12 8" stroke-dashoffset="4pt">${source}</g>`
  await setSvgSource(page, wrap(sample).replace('<svg ', '<svg viewBox="0 0 480 360" '))
  const painted = page.locator('#painted')
  await painted.evaluate(el => { el.style.cssText = 'stroke-dashoffset: 7px !important; opacity: 0.8' })
  const original = await painted.getAttribute('style')
  const offset = await page.locator('#sample').evaluate(el => getComputedStyle(el).strokeDashoffset)
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-dashoffset', offset)
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('style', original)
  await page.locator('#tool_redo').click()
  await expect(painted).toHaveCSS('stroke-dashoffset', offset)
})

for (const pattern of ['none', '12 8']) {
  test(`the eyedropper applies ${pattern} over a CSS dash pattern in one undo step`, async ({ page }) => {
    const sample = `<g stroke="black" stroke-dasharray="${pattern}" stroke-dashoffset="3">${source}</g>`
    await setSvgSource(page, wrap(sample))
    const painted = page.locator('#painted')
    await painted.evaluate(el => { el.style.cssText = 'stroke-dasharray: 2px 4px !important; stroke-dashoffset: 7px' })
    const original = await painted.getAttribute('style')
    const expected = await page.locator('#sample').evaluate(el => getComputedStyle(el).strokeDasharray)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
    await page.locator('#tool_eyedropper').click()
    await painted.click()
    await expect(painted).toHaveCSS('stroke-dasharray', expected)
    if (pattern !== 'none') await expect(painted).toHaveCSS('stroke-dashoffset', '3px')
    await page.locator('#tool_undo').click()
    await expect(painted).toHaveAttribute('style', original)
    await page.locator('#tool_redo').click()
    await expect(painted).toHaveCSS('stroke-dasharray', expected)
  })
}

test('undo restores an explicitly empty style after overriding a stylesheet dash', async ({ page }) => {
  await setSvgSource(page, wrap(`<style>#painted { stroke-dasharray: 2px 4px }</style>${source}`))
  const painted = page.locator('#painted')
  await painted.evaluate(el => el.setAttribute('style', ''))
  await expect(painted).toHaveCSS('stroke-dasharray', '2px, 4px')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-dasharray', 'none')
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('style', '')
  await expect(painted).toHaveCSS('stroke-dasharray', '2px, 4px')
})

test('the eyedropper copies the miter limit that keeps sharp joins pointed', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g fill="none" stroke="black" stroke-width="6" stroke-linejoin="miter">
      <g stroke-miterlimit="10"><path id="sample" d="M60 150L80 50L100 150"/></g>
      <path id="painted" fill="blue" d="M220 150L240 50L260 150" stroke-miterlimit="2"/>
    </g>
  </svg>`)
  const painted = page.locator('#painted')
  await expect(page.locator('#sample')).toHaveCSS('stroke-miterlimit', '10')
  await expect(painted).toHaveCSS('stroke-miterlimit', '2')
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  await expect(painted).toHaveCSS('stroke-miterlimit', '10')
  await page.locator('#tool_undo').click()
  await expect(painted).toHaveAttribute('stroke-miterlimit', '2')
  await page.locator('#tool_redo').click()
  await expect(painted).toHaveCSS('stroke-miterlimit', '10')
})

test('the eyedropper replaces CSS paint on the target and restores it in one undo', async ({ page }) => {
  const sample = `<g fill="lime" fill-opacity=".5" stroke="black" stroke-width="3" stroke-linejoin="bevel">${source}</g>`
  await setSvgSource(page, wrap(`<style>#painted { fill: purple !important; stroke-width: 7px; stroke-linejoin: round }</style>${sample}`))
  const painted = page.locator('#painted')
  await painted.evaluate(el => { el.style.cssText = 'stroke: orange !important; opacity: 0.7; fill-opacity: 0.8; cursor: crosshair' })
  const original = await painted.getAttribute('style')
  const before = await look(painted)
  const expected = await look(page.locator('#sample'))
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  expect(await look(painted)).toEqual(expected)
  await expect(painted).toHaveCSS('cursor', 'crosshair')
  await page.locator('#tool_undo').click()
  expect(await look(painted)).toEqual(before)
  await expect(painted).toHaveAttribute('style', original)
  await page.locator('#tool_redo').click()
  expect(await look(painted)).toEqual(expected)
})

test('the eyedropper applies paint immediately without removing transitions', async ({ page }) => {
  await setSvgSource(page, wrap(`<g fill="lime" stroke-width="3">${source}</g>`))
  const painted = page.locator('#painted')
  await painted.evaluate(el => { el.style.cssText = 'transition: fill 60s; stroke-width: 7px !important' })
  await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('sample')], true))
  await page.locator('#tool_eyedropper').click()
  await painted.click()
  expect(await look(painted)).toEqual(await look(page.locator('#sample')))
  await expect(painted).toHaveCSS('transition-duration', '60s')
})
