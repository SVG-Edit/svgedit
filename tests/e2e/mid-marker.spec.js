import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const addMidMarker = (page) => page.evaluate(() => {
  document.getElementById('mid_marker_list_opts').dispatchEvent(
    new CustomEvent('change', { detail: { value: 'box' } })
  )
})

const markerNames = (page) => page.evaluate(() => [...document.querySelectorAll('#mid_marker_list_opts se-list-item')]
  .map((item) => item.shadowRoot.querySelector('img').title))

const englishNames = [
  'No Marker', 'Left Arrow', 'Right Arrow', 'Box', 'Circle',
  'Open Left Arrow', 'Open Right Arrow', 'Open Box', 'Open Circle'
]

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer">
      <title>Layer 1</title>
      <line id="shape" x1="100" y1="100" x2="300" y2="200" stroke="#ff0000" stroke-width="5"
        stroke-dasharray="5,5" stroke-linecap="round" transform="rotate(30 200 150)" />
      <rect id="above" x="400" y="300" width="50" height="50" fill="#0000ff" />
    </g>
  </svg>`)
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.addToSelection([document.getElementById('shape')], true)
  })
})

test('a line keeps its styling when it gets a middle marker', async ({ page }) => {
  await addMidMarker(page)

  const shape = page.locator('#svgcontent polyline#shape')
  await expect(shape).toHaveAttribute('marker-mid', 'url(#mkr_mid_shape)')
  await expect(shape).toHaveAttribute('points', '100,100 200,150 300,200')
  await expect(shape).toHaveAttribute('stroke', '#ff0000')
  await expect(shape).toHaveAttribute('stroke-dasharray', '5,5')
  await expect(shape).toHaveAttribute('stroke-linecap', 'round')
  await expect(shape).toHaveAttribute('transform', 'rotate(30 200 150)')
  // The editor sets this on every new shape
  await expect(shape).toHaveAttribute('style', 'pointer-events: inherit;')
})

test('a line keeps namespaced attributes and does not gain a fill', async ({ page }) => {
  const namespace = 'http://svg-edit.googlecode.com'
  await page.locator('#shape').evaluate((line, namespace) => {
    line.setAttributeNS(namespace, 'se:connector', 'svg_1 svg_2')
    line.style.fill = '#00ff00'
  }, namespace)
  await addMidMarker(page)

  const shape = page.locator('#svgcontent polyline#shape')
  await expect(shape).toHaveCSS('fill', 'none')
  expect(await shape.evaluate((element, namespace) => (
    element.getAttributeNS(namespace, 'connector')
  ), namespace)).toBe('svg_1 svg_2')
})

test('a line keeps the styling of a stylesheet rule for lines', async ({ page }) => {
  await page.evaluate(() => {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
    style.textContent = 'line { stroke: #00ff00; stroke-dasharray: 9 3; opacity: 0.5 } polyline { fill: #0000ff }'
    document.getElementById('svgcontent').prepend(style)
  })
  const shape = page.locator('#svgcontent #shape')
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 255, 0)')
  const dashes = await shape.evaluate((element) => getComputedStyle(element).strokeDasharray)
  await addMidMarker(page)

  await expect(page.locator('#svgcontent polyline#shape')).toHaveCount(1)
  await expect(shape).toHaveCSS('stroke', 'rgb(0, 255, 0)')
  await expect(shape).toHaveCSS('stroke-dasharray', dashes)
  await expect(shape).toHaveCSS('opacity', '0.5')
  await expect(shape).toHaveCSS('fill', 'none')
})

test('undo and redo a middle marker on a line', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const shape = page.locator('#svgcontent #shape')
  const tagName = () => shape.evaluate((element) => element.tagName)
  await addMidMarker(page)
  await expect.poll(tagName).toBe('polyline')

  await page.locator('#tool_undo').click()
  await expect(shape).toHaveCount(1)
  expect(await tagName()).toBe('line')
  expect(await shape.evaluate((element) => element.nextElementSibling.id)).toBe('above')

  await page.locator('#tool_undo').click()
  await expect(shape).not.toHaveAttribute('marker-mid')

  await page.locator('#tool_redo').click()
  await page.locator('#tool_redo').click()
  await expect(shape).toHaveCount(1)
  expect(await tagName()).toBe('polyline')
  await expect(shape).toHaveAttribute('marker-mid', 'url(#mkr_mid_shape)')
  expect(errors).toEqual([])
})

test('the marker lists show the name of every marker', async ({ page }) => {
  await expect(page.locator('#mid_marker_list_opts').getByTitle('Select mid marker type')).toBeVisible()
  expect(await markerNames(page)).toEqual(englishNames)
})

test('the marker lists are in English when the editor does not have the language', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/index.html?lang=pt')
  await expect(page.locator('#mid_marker_list_opts se-list-item')).toHaveCount(9)
  expect(await page.evaluate(() => window.svgEditor.configObj.pref('lang'))).toBe('pt')
  expect(await markerNames(page)).toEqual(englishNames)
  expect(errors).toEqual([])
})

test('adding a middle marker preserves physical and percentage lengths and the line label', async ({ page }) => {
  const shape = page.locator('#svgcontent #shape')
  await shape.evaluate(line => {
    line.removeAttribute('transform')
    line.setAttribute('x1', '1in')
    line.setAttribute('x2', '50%')
    line.setAttribute('y1', '24pt')
    line.setAttribute('y2', '25%')
    line.setAttribute('aria-labelledby', 'street')
    line.innerHTML = '<title id="street">Main Street</title><desc>Eastbound</desc>'
  })
  await addMidMarker(page)
  const check = async () => {
    await expect(page.locator('#svgcontent polyline#shape')).toHaveCount(1)
    expect(await shape.evaluate(el => Array.from(el.points, p => [Math.round(p.x), Math.round(p.y)])))
      .toEqual([[96, 32], [208, 76], [320, 120]])
    await expect(shape.locator('title#street')).toHaveText('Main Street')
    await expect(shape.locator('desc')).toHaveText('Eastbound')
    await expect(shape).toHaveAttribute('aria-labelledby', 'street')
  }
  await check()
  await page.locator('#tool_undo').click()
  await expect(page.locator('line#shape > title#street')).toHaveText('Main Street')
  await expect(shape).toHaveAttribute('x2', '50%')
  await page.locator('#tool_redo').click()
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

test('adding a middle marker preserves the stroke against important polyline rules', async ({ page }) => {
  await page.addStyleTag({ content: '#svgcontent polyline { stroke: blue !important; fill: green !important }' })
  const shape = page.locator('#svgcontent #shape')
  await expect(shape).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await addMidMarker(page)
  await expect(shape).toHaveAttribute('marker-mid', 'url(#mkr_mid_shape)')
  const paint = () => shape.evaluate(el => [getComputedStyle(el).stroke, getComputedStyle(el).fill])
  expect(await paint()).toEqual(['rgb(255, 0, 0)', 'none'])
  await page.locator('#tool_undo').click()
  await expect(page.locator('line#shape')).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await page.locator('#tool_redo').click()
  await expect(page.locator('polyline#shape')).toHaveCount(1)
  expect(await paint()).toEqual(['rgb(255, 0, 0)', 'none'])
})

test('a middle marker keeps layered paint through reopening and stroke edits', async ({ page }) => {
  await setSvgSource(page, `<svg width="400" height="200" xmlns="http://www.w3.org/2000/svg">
    <style>@layer drawing { polyline { stroke: blue !important; fill: green !important } }</style>
    <line id="route" x1="20" y1="50" x2="200" y2="50" stroke="red" stroke-width="5"/>
  </svg>`)
  const route = page.locator('#svgcontent #route')
  await route.evaluate(el => window.svgEditor.svgCanvas.selectOnly([el]))
  await addMidMarker(page)
  await expect(route).toHaveAttribute('marker-mid', 'url(#mkr_mid_route)')
  await expect(route).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(route).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await expect(route).toHaveCSS('fill', 'none')
  await route.evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([el])
    canvas.setColor('stroke', '#00ff00')
  })
  await expect(route).toHaveCSS('stroke', 'rgb(0, 255, 0)')
  await page.locator('#tool_undo').click()
  await expect(route).toHaveCSS('stroke', 'rgb(255, 0, 0)')
  await page.locator('#tool_redo').click()
  await expect(route).toHaveCSS('stroke', 'rgb(0, 255, 0)')
})
