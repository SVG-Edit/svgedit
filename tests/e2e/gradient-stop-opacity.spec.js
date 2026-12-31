import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('gradient stop colors keep their opacity until the alpha value changes', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="paint">
      <stop offset="0" stop-color="red" stop-opacity="0"/>
      <stop offset="1" stop-color="#0000ff" stop-opacity="50%"/>
    </linearGradient></defs>
    <rect id="shape" x="20" y="20" width="160" height="60" fill="url(#paint)"/>
  </svg>`)
  await page.locator('#shape').click()
  await page.locator('#fill_color #picker').click()
  const handles = page.locator('#fill_color .jGraduate_StopSlider g path[stroke]')
  await expect(handles).toHaveCount(2)
  const picker = page.locator('#fill_color [id$="_jGraduate_stopPicker"]')
  const apply = () => page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const drawnStops = () => page.locator('#shape').evaluate(shape => {
    const gradient = document.getElementById(shape.getAttribute('fill').slice(5, -1))
    return Array.from(gradient.querySelectorAll('stop'), stop => {
      const { stopColor, stopOpacity } = getComputedStyle(stop)
      return [stopColor, stopOpacity]
    })
  })
  for (const [index, alpha] of ['00', '80'].entries()) {
    await handles.nth(index).dblclick()
    await expect(picker.locator('input.AHex')).toHaveValue(alpha)
    if (index === 0) await expect(picker.locator('input.Hex')).toHaveValue(/^ff0000$/i)
    await picker.locator('input.Hex').fill('00ff00')
    await picker.locator('input.Hex').press('End')
    await picker.locator('input.Ok').click()
    await expect(handles.nth(index)).toHaveCSS('fill', 'rgb(0, 255, 0)')
  }
  await apply()
  const green = 'rgb(0, 255, 0)'
  expect(await drawnStops()).toEqual([[green, '0'], [green, '0.5']])

  await page.locator('#fill_color #picker').click()
  for (const [index, alpha] of ['100', '0'].entries()) {
    await handles.nth(index).dblclick()
    const percent = picker.locator('tr.Alpha input[type=text]')
    await percent.fill(alpha)
    await percent.press('End')
    await picker.locator('input.Ok').click()
  }
  await apply()
  expect(await drawnStops()).toEqual([[green, '1'], [green, '0']])
})

test('accepting a gradient stop keeps the alpha in its color through save and reopen', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="fade">
      <stop offset="0" stop-color="rgba(255, 0, 0, .25)" stop-opacity=".5"/>
      <stop offset="1" stop-color="blue"/>
    </linearGradient></defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#fade)"/>
  </svg>`)
  const firstStop = () => page.locator('#sample').evaluate(shape => {
    const gradient = document.getElementById(shape.getAttribute('fill').slice(5, -1))
    const { stopColor, stopOpacity } = getComputedStyle(gradient.querySelector('stop'))
    return [stopColor, stopOpacity]
  })
  const original = await firstStop()
  expect(original).toEqual(['rgba(255, 0, 0, 0.25)', '0.5'])
  await page.locator('#sample').click()
  await page.locator('#fill_color #picker').click()
  await page.locator('#fill_color .jGraduate_StopSlider g path[stroke]').first().dblclick()
  const picker = page.locator('#fill_color .jGraduate_stopPicker')
  await expect(picker.locator('input.Hex')).toHaveValue(/^ff0000$/i)
  await picker.locator('input.Ok').click()
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await firstStop()).toEqual(original)
})
