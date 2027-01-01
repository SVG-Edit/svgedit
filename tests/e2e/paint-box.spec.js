import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const size = 'x="50" y="50" width="100" height="80"'
const drawing = content => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
  <style>.sheet { fill: red; fill-opacity: 0.5 }</style>
  <defs><linearGradient id="ink"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>
  <g class="layer"><title>Layer 1</title>${content}</g>
</svg>`
const select = (page, id) => page.evaluate(id =>
  window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true), id)
const expectBox = async (page, type, fill, opacity) => {
  const box = page.locator(`#${type}_color #block rect`)
  await expect(box).toHaveAttribute('fill', fill)
  await expect(box).toHaveAttribute('opacity', opacity)
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
})

// Content with a shape #painted, and its paint: color, opacity
const paints = {
  'a color name': [`<rect id="painted" ${size} fill="red"/>`, '#ff0000', '1'],
  'a missing paint server fallback': [`<rect id="painted" ${size} fill="url(#missing) red" fill-opacity="0.5"/>`, '#ff0000', '0.5'],
  'an rgb() color': [`<rect id="painted" ${size} fill="rgb(255, 0, 0)"/>`, '#ff0000', '1'],
  'a short hex color': [`<rect id="painted" ${size} fill="#f00"/>`, '#ff0000', '1'],
  'a translucent color': [`<rect id="painted" ${size} fill="rgba(255, 0, 0, 0.5)" fill-opacity="0.5"/>`, '#ff0000', '0.25'],
  'a color outside sRGB': [`<rect id="painted" ${size} fill="color(display-p3 1 0 0)"/>`, '#ff0000', '1'],
  'an opacity in percent': [`<rect id="painted" ${size} fill="#ff0000" fill-opacity="50%"/>`, '#ff0000', '0.5'],
  'no fill of its own': [`<rect id="painted" ${size}/>`, '#000000', '1'],
  'the fill of its group': [`<g fill="red" fill-opacity="0.5"><rect id="painted" ${size}/></g>`, '#ff0000', '0.5'],
  'the current color': [`<g color="red"><rect id="painted" ${size} fill="currentColor"/></g>`, '#ff0000', '1'],
  'the fill of a style sheet': [`<rect id="painted" class="sheet" ${size} fill="#0000ff"/>`, '#ff0000', '0.5'],
  'a gradient with parentheses in its ID': [`<defs><linearGradient id="ink(1)"><stop stop-color="lime"/><stop offset="1" stop-color="purple"/></linearGradient></defs>
    <rect id="painted" ${size} fill='url("#ink(1)")'/>`, 'url(#gradbox_fill)', '1'],
  'a gradient in quotes': [`<rect id="painted" ${size} fill='url("#ink")'/>`, 'url(#gradbox_fill)', '1'],
  'a gradient after a space': [`<rect id="painted" ${size} fill="url( #ink )"/>`, 'url(#gradbox_fill)', '1'],
  'the gradient of its group': [`<g fill="url(#ink)"><rect id="painted" ${size}/></g>`, 'url(#gradbox_fill)', '1']
}

for (const [name, [content, fill, opacity]] of Object.entries(paints)) {
  test(`the fill box shows ${name}, and accepting it keeps the look`, async ({ page }) => {
    await setSvgSource(page, drawing(content))
    const look = () => page.locator('#painted').evaluate(async elem => {
      window.svgEditor.svgCanvas.clearSelection()
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())}`
      await image.decode()
      const context = new OffscreenCanvas(300, 200).getContext('2d')
      context.drawImage(image, 0, 0)
      return [60, 100, 140].flatMap(x => [...context.getImageData(x, 90, 1, 1).data])
    })
    const before = await look()
    await select(page, 'painted')
    await expectBox(page, 'fill', fill, opacity)

    await page.locator('#fill_color #picker').click()
    await page.locator(`#fill_color ${fill.startsWith('url') ? 'input[id$="_jGraduate_Ok"]' : 'input.Ok'}`).click()

    const after = await look()
    expect(Math.max(...before.map((value, i) => Math.abs(value - after[i])))).toBeLessThan(4)
  })
}

test('the paint boxes show the outline and fill of a group and of shapes without them', async ({ page }) => {
  await setSvgSource(page, drawing(`
    <g id="group"><title>Two</title><rect width="20" height="20" fill="red" stroke="blue"/><rect x="30" width="20" height="20" fill="#f00" stroke="blue"/></g>
    <g id="faded" fill="red" fill-opacity="0.5"><rect width="20" height="20"/><g><rect x="30" width="20" height="20"/></g></g>
    <g id="mixed"><rect class="sheet" width="20" height="20" fill="lime"/><rect x="30" width="20" height="20" fill="lime"/></g>
    <g stroke="blue"><rect id="outlined" ${size} fill="none"/></g>
    <rect id="clear" ${size} fill="transparent"/>
    <rect id="plain" ${size}/>`))
  await select(page, 'group')
  await expectBox(page, 'fill', '#ff0000', '1')
  await expectBox(page, 'stroke', '#0000ff', '1')
  await select(page, 'faded')
  await expectBox(page, 'fill', '#ff0000', '0.5')
  await select(page, 'group')
  await select(page, 'mixed')
  await expectBox(page, 'fill', '#ff0000', '1')
  await select(page, 'outlined')
  await expectBox(page, 'fill', 'none', '1')
  await expectBox(page, 'stroke', '#0000ff', '1')
  await select(page, 'clear')
  await expectBox(page, 'fill', 'none', '1')
  await select(page, 'plain')
  await expectBox(page, 'fill', '#000000', '1')
  await expectBox(page, 'stroke', 'none', '1')
})

test('the fill box looks past the wireframe view and keeps its color when the shape is deleted', async ({ page }) => {
  await setSvgSource(page, drawing(`<rect id="painted" ${size} fill="red"/>`))
  await page.locator('#tool_wireframe').click()
  await select(page, 'painted')
  await expectBox(page, 'fill', '#ff0000', '1')
  await expect(page.locator('#workarea')).toHaveClass(/wireframe/)
  await page.keyboard.press('Delete')
  await expect(page.locator('#painted')).toHaveCount(0)
  await expectBox(page, 'fill', '#ff0000', '1')
})

test('accepting a solid fill keeps its fractional opacity', async ({ page }) => {
  await setSvgSource(page, drawing(`<rect id="painted" ${size} fill="#ff0000" fill-opacity="0.375"/>`))
  await select(page, 'painted')
  await page.locator('#fill_color #picker').click()
  const hex = page.locator('#fill_color input.Hex')
  await hex.selectText()
  await hex.pressSequentially('0000ff')
  await hex.blur()
  await page.locator('#fill_color input.Ok').click()
  await expect(page.locator('#painted')).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(page.locator('#painted')).toHaveCSS('fill-opacity', '0.375')
})

test('accepting a solid fill applies a typed percentage with the same alpha byte', async ({ page }) => {
  await setSvgSource(page, drawing(`<rect id="painted" ${size} fill="#ff0000" fill-opacity="0.379"/>`))
  await select(page, 'painted')
  await page.locator('#fill_color #picker').click()
  const alpha = page.locator('#fill_color tr.Alpha input[type="text"]')
  await alpha.fill('38')
  await alpha.blur()
  await page.locator('#fill_color input.Ok').click()
  await expect(page.locator('#painted')).toHaveCSS('fill-opacity', '0.38')
})

test('accepting a solid fill retains an opacity edit from the gradient tab', async ({ page }) => {
  await setSvgSource(page, drawing(`<rect id="painted" ${size} fill="#ff0000" fill-opacity="0.375"/>`))
  await select(page, 'painted')
  await page.locator('#fill_color #picker').click()
  await page.locator('#fill_color .jGraduate_tab_lingrad').click()
  await page.locator('#fill_color .jGraduate_OpacField input').fill('65')
  await page.locator('#fill_color .jGraduate_tab_color').click()
  await page.locator('#fill_color input.Ok').click()
  await expect(page.locator('#painted')).toHaveCSS('fill-opacity', '0.65')
})
