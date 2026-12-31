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
  const handles = page.locator('#fill_color .jGraduate_StopSlider g path[stroke]')
  await expect(handles).toHaveCount(3)
  const positions = await handles.evaluateAll(nodes => nodes.map(node => node.getCTM().e))
  expect(positions[2]).toBeGreaterThan(positions[0])
  expect(positions[1]).toBeCloseTo((positions[0] + positions[2]) / 2)
  const first = await handles.first().boundingBox()
  const last = await handles.last().boundingBox()
  const y = first.y + first.height / 2
  await page.mouse.move(first.x + first.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2 + (last.x - first.x) * 0.75, y)
  await page.mouse.up()
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const offsets = await page.locator('#shape').evaluate(shape => {
    const gradient = document.getElementById(shape.getAttribute('fill').slice(5, -1))
    return Array.from(gradient.querySelectorAll('stop'), stop => stop.offset.baseVal)
  })
  expect(offsets[0]).toBe(0.5)
  expect(offsets[1]).toBeCloseTo(0.75, 1)
  expect(offsets[2]).toBe(1)
})
