import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const addMidMarker = (page) => page.evaluate(() => {
  document.getElementById('mid_marker_list_opts').dispatchEvent(
    new CustomEvent('change', { detail: { value: 'box' } })
  )
})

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
