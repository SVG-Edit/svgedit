import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('the gradient slider positions percentage stops and lets them cross', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="paint">
      <stop offset="0%" stop-color="#ff0000" stop-opacity="0"/>
      <stop offset="50%" stop-color="#00ff00" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#0000ff"/>
    </linearGradient></defs>
    <rect id="shape" x="20" y="20" width="160" height="60" fill="url(#paint)"/>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#fill_color #picker').click()
  const slider = page.locator('#fill_color .jGraduate_StopSlider')
  const handles = slider.locator('g path[stroke]')
  await expect(handles).toHaveCount(3)
  const positions = await handles.evaluateAll(nodes => nodes.map(node => node.getCTM().e))
  const { start, end, targetX } = await slider.locator('line').evaluate(line => {
    const start = line.x1.baseVal.value
    const end = line.x2.baseVal.value
    const target = new DOMPoint(start + 0.75 * (end - start), line.y1.baseVal.value)
    return { start, end, targetX: target.matrixTransform(line.getScreenCTM()).x }
  })
  expect(positions).toEqual([start, (start + end) / 2, end])
  const first = await handles.first().boundingBox()
  const last = await handles.last().boundingBox()
  const y = first.y + first.height / 2
  await page.mouse.move(first.x + first.width / 2, y)
  await page.mouse.down()
  // Clamp to the last stop after crossing the middle one: red must still precede blue.
  await page.mouse.move(last.x + last.width, y)
  const stopsAtEdge = await page.locator('#fill_color linearGradient[id$="_lg_jgraduate_grad"] > stop')
    .evaluateAll(stops => stops.map(stop => [stop.offset.baseVal, stop.getAttribute('stop-color')]))
  expect(stopsAtEdge).toEqual([[0.5, '#00ff00'], [1, '#ff0000'], [1, '#0000ff']])
  await page.mouse.move(targetX, y + 15)
  await page.mouse.up()
  await expect(handles).toHaveCount(3)
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const offsets = await page.locator('#shape').evaluate(shape => {
    const gradient = document.getElementById(shape.getAttribute('fill').slice(5, -1))
    return Array.from(gradient.querySelectorAll('stop'), stop => stop.offset.baseVal)
  })
  expect(offsets[0]).toBe(0.5)
  expect(offsets[1]).toBeCloseTo(0.75, 2)
  expect(offsets[2]).toBe(1)
})

for (const start of [0, 0.25]) {
  test(`adding stops at the slider edges preserves the first color at ${start}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <defs><linearGradient id="paint">
        <stop offset="${start}" stop-color="red"/>
        <stop offset=".75" stop-color="blue" stop-opacity=".5"/>
      </linearGradient></defs>
      <rect id="shape" width="160" height="60" fill="url(#paint)"/>
    </svg>`)
    await page.locator('#shape').click()
    await page.locator('#fill_color #picker').click()
    const slider = page.locator('#fill_color .jGraduate_StopSlider svg')
    const bar = await slider.locator('line').boundingBox()
    for (const x of [bar.x - 3, bar.x + bar.width + 3]) await page.mouse.click(x, bar.y)
    const stops = page.locator('#fill_color linearGradient[id$="_lg_jgraduate_grad"] > stop')
    await expect(stops).toHaveCount(4)
    expect.soft(await stops.evaluateAll(nodes => nodes.map(node => node.offset.baseVal))).toEqual([0, start, 0.75, 1])
    await expect(stops.first()).toHaveCSS('stop-color', 'rgb(255, 0, 0)')
    await expect(stops.nth(1)).toHaveCSS('stop-color', 'rgb(255, 0, 0)')
    await expect(stops.last()).toHaveCSS('stop-color', 'rgb(0, 0, 255)')
    await expect(stops.last()).toHaveCSS('stop-opacity', '0.5')
  })
}
