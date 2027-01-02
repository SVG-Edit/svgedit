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
      <stop offset="0.5" stop-color="rgba(255, 0, 0, .25)" stop-opacity=".5"/>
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
  await expect(picker).toBeHidden()
  await expect(page.locator('#fill_color .jGraduate_StopSlider g path[stroke]').first()).toHaveCSS('fill', original[0])
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
  await setSvgSource(page, saved)
  expect(await firstStop()).toEqual(original)
  // Sample before the first stop, where the color is constant.
  const alpha = await page.evaluate(async svg => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(40, 40, 1, 1).data[3]
  }, saved)
  expect(alpha).toBe(32)
})

test('the picker preserves a styled wide-gamut stop until its RGB changes', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="wide">
      <stop offset="0" stop-color="blue"/>
      <stop offset="1" stop-color="white"/>
    </linearGradient></defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#wide)"/>
  </svg>`)
  const color = 'color(display-p3 1 0 0 / 0.25)'
  await page.locator('#wide stop').first().evaluate((stop, value) => { stop.style.stopColor = value }, color)
  await page.locator('#sample').click()
  await page.locator('#fill_color #picker').click()
  const handle = page.locator('#fill_color .jGraduate_StopSlider g path[stroke]').first()
  const picker = page.locator('#fill_color .jGraduate_stopPicker')
  await handle.dblclick()
  const hex = picker.locator('input.Hex')
  await expect(hex).toHaveValue(/^ff0000$/i)
  await picker.locator('input.Ok').click()
  await expect(handle).toHaveCSS('fill', color)
  await handle.dblclick()
  await hex.fill('000000')
  await hex.press('End')
  await picker.locator('input.Ok').click()
  await expect(handle).toHaveCSS('fill', 'rgb(0, 0, 0)')
})

test('accepting a fully transparent gradient keeps the fill invisible', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <defs><linearGradient id="fade">
      <stop stop-color="red"/><stop offset="1" stop-color="blue"/>
    </linearGradient></defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#fade)" fill-opacity="0" stroke="black"/>
  </svg>`)
  const shape = page.locator('#sample')
  await shape.click()
  await page.locator('#fill_color #picker').click()
  const opacity = page.locator('#fill_color input[id$="_jGraduate_OpacInput"]')
  await expect(opacity).toBeVisible()
  expect(await opacity.inputValue()).toBe('0')
  const x = page.locator('#fill_color input[id$="_jGraduate_x1"]')
  await x.fill('0.25')
  await x.press('Tab')
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  await expect(opacity).toBeHidden()
  const applied = await shape.evaluate(el => document.getElementById(el.getAttribute('fill').slice(5, -1)).getAttribute('x1'))
  expect(applied).toBe('0.25')
  await expect(shape).toHaveCSS('fill-opacity', '0')
})

test('editing a stop overrides its class without changing other stops', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>.tinted { stop-color: red !important; stop-opacity: .5 }</style>
    <defs><linearGradient id="fade">
      <stop class="tinted" stop-color="black" offset="0"/>
      <stop stop-color="blue" offset="1"/>
    </linearGradient></defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#fade)"/>
  </svg>`)
  await page.locator('#sample').click()
  await page.locator('#fill_color #picker').click()
  await page.locator('#fill_color .jGraduate_StopSlider g path[stroke]').first().dblclick()
  const picker = page.locator('#fill_color .jGraduate_stopPicker')
  await expect(picker.locator('input.Hex')).toHaveValue(/^ff0000$/i)
  await expect(picker.locator('input.AHex')).toHaveValue('80')
  await picker.locator('input.Hex').fill('00ff00')
  await picker.locator('input.Hex').press('End')
  const opacity = picker.locator('tr.Alpha input[type=text]')
  await opacity.fill('100')
  await opacity.press('End')
  await picker.locator('input.Ok').click()
  await page.locator('#fill_color input[id$="_jGraduate_Ok"]').click()
  const colors = await page.locator('#sample').evaluate(shape => {
    const gradient = document.getElementById(shape.getAttribute('fill').slice(5, -1))
    return Array.from(gradient.querySelectorAll('stop'), stop => {
      const { stopColor, stopOpacity } = getComputedStyle(stop)
      return [stopColor, stopOpacity]
    })
  })
  expect(colors).toEqual([['rgb(0, 255, 0)', '1'], ['rgb(0, 0, 255)', '1']])
})

test('the picker previews inherited stops and combines color alpha with stop opacity', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
    <style>.source stop { stop-color: rgba(255, 0, 0, .5); stop-opacity: .5 }</style>
    <defs>
      <linearGradient id="template" class="source"><stop offset="0"/><stop offset="1"/></linearGradient>
      <linearGradient id="fade" href="#template"/>
    </defs>
    <rect id="sample" x="20" y="20" width="160" height="60" fill="url(#fade)"/>
  </svg>`)
  await page.locator('#sample').click()
  await page.locator('#fill_color #picker').click()
  const stop = page.locator('#fill_color linearGradient[id$="_lg_jgraduate_grad"] > stop').first()
  await expect(stop).toHaveCSS('stop-color', 'rgba(255, 0, 0, 0.5)')
  await expect(stop).toHaveCSS('stop-opacity', '0.5')
  await page.locator('#fill_color .jGraduate_StopSlider g path[stroke]').first().dblclick()
  await expect(page.locator('#fill_color .jGraduate_stopPicker input.AHex')).toHaveValue('40')
})
