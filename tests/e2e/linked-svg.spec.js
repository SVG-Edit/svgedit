import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test('ungroup preserves inherited paint on linked SVG shapes', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <symbol id="painted" fill="red">
        <rect x="80" y="80" width="32" height="28"/>
        <rect x="128" y="80" width="24" height="28" fill="blue" stroke="none"/>
      </symbol>
    </defs>
    <g class="layer">
      <title>Layer 1</title>
      <use id="linked" href="#painted" fill="green" stroke="purple"/>
    </g>
  </svg>`)

  await clickDrawing(page, 92, 92, { button: 'right' })
  await page.locator('#cmenu_canvas a[href="#ungroup"]').click()
  await expect(page.locator('#linked')).toHaveCount(0)

  const inherited = page.locator('#svgcontent g.layer > rect[width="32"]')
  await expect(inherited).toHaveCSS('fill', 'rgb(255, 0, 0)')
  await expect(inherited).toHaveCSS('stroke', 'rgb(128, 0, 128)')

  const explicit = page.locator('#svgcontent g.layer > rect[width="24"]')
  await expect(explicit).toHaveCSS('fill', 'rgb(0, 0, 255)')
  await expect(explicit).toHaveCSS('stroke', 'none')
})

test('ungroup keeps the palette color applied to an imported SVG', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.locator('#main_button').click()
  const chooserPromise = page.waitForEvent('filechooser')
  await page.locator('#tool_import').click()
  const chooser = await chooserPromise
  await chooser.setFiles({
    name: 'rectangle.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg width="80" height="60" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="30" height="20"/></svg>')
  })

  const linked = page.locator('#svgcontent g.layer > use')
  await linked.click()
  await page.locator('#palette #js-se-palette [data-rgb="#ff0000"]').click()
  await expect(linked).toHaveAttribute('fill', '#ff0000')
  // Browsers disagree on the box of a `use`, so point at its shape instead
  const point = await linked.evaluate(el => {
    const { x, y } = new DOMPoint(25, 20).matrixTransform(el.getScreenCTM())
    return { x, y }
  })
  await page.mouse.click(point.x, point.y, { button: 'right' })
  await page.locator('#cmenu_canvas a[href="#ungroup"]').click()
  await expect(linked).toHaveCount(0)
  await expect(page.locator('#svgcontent g.layer > rect')).toHaveCSS('fill', 'rgb(255, 0, 0)')
})

test('unlink keeps styled paint and currentColor through a switch', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <defs><symbol id="styled">
      <switch><rect width="50" height="50" stroke="currentColor"/></switch>
      <circle cx="90" cy="90" r="20"/>
    </symbol></defs>
    <g class="layer"><title>Layer 1</title><use id="linked" href="#styled"/></g>
  </svg>`)
  await page.addStyleTag({ content: '#styled { fill: green } #linked { color: purple }' })
  await page.locator('#linked').evaluate(el => {
    el.style.stroke = 'blue'
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([el])
    canvas.ungroupSelectedElement()
  })
  const rect = page.locator('#svgcontent g.layer switch rect')
  await expect(rect).toHaveCSS('fill', 'rgb(0, 128, 0)')
  await expect(rect).toHaveCSS('stroke', 'rgb(128, 0, 128)')
  await expect(page.locator('#svgcontent g.layer circle')).toHaveCSS('stroke', 'rgb(0, 0, 255)')
})

test('undo restores the nested SVG wrapper and its contents', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
    <g class="layer"><title>Layer 1</title>
      <g id="wrapper" transform="translate(12 16)"><svg x="24" y="30" width="80" height="80"><rect width="40" height="40" fill="green"/></svg></g>
    </g>
  </svg>`)
  const wrapper = page.locator('#wrapper')
  const shape = page.locator('#svgcontent g.layer rect')
  const before = await shape.boundingBox()
  const linked = el => window.svgEditor.svgCanvas.getDataStorage().get(el, 'gsvg') === el.firstElementChild
  expect(await wrapper.evaluate(linked)).toBe(true)
  await wrapper.evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([el])
    canvas.ungroupSelectedElement()
  })
  await expect(wrapper).toHaveCount(0)
  expect(await shape.boundingBox()).toEqual(before)
  await page.locator('#tool_undo').click()
  expect(await wrapper.evaluate(linked)).toBe(true)
  await expect(wrapper).toHaveAttribute('transform', 'translate(12 16)')
  expect(await shape.boundingBox()).toEqual(before)
  await page.locator('#tool_redo').click()
  await expect(wrapper).toHaveCount(0)
  expect(await shape.boundingBox()).toEqual(before)
})

test('linked import keeps colors scoped to the original SVG root ID', async ({ page }) => {
  await visitAndApproveStorage(page)
  const pixels = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.importSvgString(`<svg xmlns="http://www.w3.org/2000/svg" id="logo" width="80" height="40">
      <style>#logo .left { fill: red } svg#logo .right { fill: blue }</style>
      <rect class="left" width="40" height="40"/>
      <rect class="right" x="40" width="40" height="40"/>
    </svg>`, true)
    const image = new Image()
    image.src = 'data:image/svg+xml,' + encodeURIComponent(canvas.getSvgString())
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [20, 60].map(x => [...ctx.getImageData(x, 20, 1, 1).data])
  })
  expect(pixels).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]])
})
