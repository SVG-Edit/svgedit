import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('Inline styles in a drawing with a style sheet', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const drawing = (sheet, shapes) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    ${sheet}
    <g class="layer"><title>Layer 1</title>${shapes}</g>
  </svg>`
  const source = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())

  test('have priority over the style sheet after opening and saving', async ({ page }) => {
    // The first shape is like a node of a Mermaid diagram, the second one like a line of a Matplotlib chart
    await setSvgSource(page, drawing('<style>.node rect { fill: #ececff; stroke: #9370db; stroke-width: 1px } * { stroke-linejoin: round }</style>', `
      <g class="node"><rect id="node" width="50" height="50" style="fill:#ff9966 !important;stroke:#333333;stroke-width:4px"/></g>
      <path id="line" d="M60 10h50v50" style="fill:none;stroke:#1f77b4;stroke-linejoin:miter"/>
      <g class="node"><rect id="plain" x="120" width="50" height="50"/></g>`))

    const check = async () => {
      const node = page.locator('#svgcontent #node')
      await expect(node).toHaveCSS('fill', 'rgb(255, 153, 102)')
      await expect(node).toHaveCSS('stroke', 'rgb(51, 51, 51)')
      await expect(node).toHaveCSS('stroke-width', '4px')
      await expect(page.locator('#svgcontent #line')).toHaveCSS('stroke-linejoin', 'miter')
      await expect(page.locator('#svgcontent #plain')).toHaveCSS('fill', 'rgb(236, 236, 255)')
      // The panels of the editor read the attributes
      await expect(node).toHaveAttribute('fill', '#ff9966')
    }
    await check()
    await setSvgSource(page, await source(page))
    await check()
  })

  test('still become attributes where the style sheet does not matter', async ({ page }) => {
    await page.emulateMedia({ media: 'screen' })
    await setSvgSource(page, drawing(`<style>.other { fill: red } #shape { stroke: red } #shape:hover { fill: red }</style>
      <style media="print">#shape { fill: red }</style>
      <style>@media print { #shape { fill: red } }</style>
      <style>@supports (display: unknown) { #shape { fill: red } }</style>`, '<rect id="shape" width="50" height="50" style="fill:blue"/>'))
    const shape = page.locator('#svgcontent #shape')
    await expect(shape).toHaveAttribute('fill', 'blue')
    expect(await shape.evaluate(elem => elem.style.fill)).toBe('')
  })

  test('keep no reference to another file', async ({ page }) => {
    await setSvgSource(page, drawing('<style>rect { fill: red }</style>', `
      <rect id="shape" width="50" height="50" style="fill:url( 'https://example.com/a.svg#b')"/>`))
    const shape = page.locator('#svgcontent #shape')
    await expect(shape).toHaveCSS('fill', 'rgb(255, 0, 0)')
    expect(await shape.evaluate(elem => elem.style.fill)).toBe('')
    await expect(shape).not.toHaveAttribute('fill')
  })

  test('keep no reference that is written in another way', async ({ page }) => {
    const values = {
      fill: String.raw`u\72l(https://example.com/a.svg#b)`,
      filter: String.raw`url(#a) \75 rl(https://example.com/a.svg#b)`,
      stroke: "url(' https://example.com/a.svg#b')",
      mask: "image-set('https://example.com/a.png' 1x)",
      cursor: "url(#a), url('https://example.com/a.png'), auto"
    }
    await setSvgSource(page, drawing('<style>rect { fill: red; filter: none; stroke: red; mask: none; cursor: auto }</style>',
      Object.entries(values).map(([name, value]) => `<rect id="${name}" width="50" height="50" style="${name}:${value}"/>`).join('')))
    expect(await page.locator('#svgcontent rect').evaluateAll(rects => rects.map(({ id, style }) => style.getPropertyValue(id))))
      .toEqual(['', '', '', '', ''])
    for (const name of ['fill', 'filter', 'stroke']) await expect(page.locator(`#svgcontent #${name}`)).not.toHaveAttribute(name)
  })

  test('keep a reference with an escape to a part of the drawing', async ({ page }) => {
    await setSvgSource(page, drawing('<style>rect { fill: red }</style>', String.raw`
      <defs><linearGradient id="a.b"><stop stop-color="blue"/></linearGradient></defs>
      <rect id="shape" width="50" height="50" style="fill:url(#a\.b)"/>`))
    expect(await page.locator('#svgcontent #shape').evaluate(elem => elem.style.fill)).toContain('#a')
  })

  test('keep their gradients when the drawing is imported and has IDs like the new ones', async ({ page }) => {
    const colors = ['blue', 'teal', 'lime', 'pink', 'gold']
    await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg), drawing(`
      <style>rect { fill: red }</style><defs>${colors.map((color, i) =>
        `<linearGradient id="svg_${i + 1}"><stop stop-color="${color}"/></linearGradient>`).reverse().join('')}</defs>`,
    colors.map((color, i) => `<rect width="50" height="50" style="fill:url(#svg_${i + 1})"/>`).join('')))
    expect(await page.locator('#svgcontent symbol rect').evaluateAll(rects => rects.map(rect => {
      const id = getComputedStyle(rect).fill.match(/#([^"')]+)/)?.[1]
      return document.getElementById(id)?.firstElementChild.getAttribute('stop-color')
    }))).toEqual(colors)
  })

  test('keep their gradient when the drawing is imported', async ({ page }) => {
    await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg), drawing(`
      <style>rect { fill: red }</style>
      <defs><linearGradient id="fade"><stop offset="0" stop-color="blue"/><stop offset="1" stop-color="teal"/></linearGradient></defs>`,
    '<rect width="50" height="50" style="fill:url(#fade)"/>'))
    const fill = await page.locator('#svgcontent symbol rect').evaluate(rect => {
      const id = getComputedStyle(rect).fill.match(/#([^"')]+)/)?.[1]
      return document.getElementById(id)?.localName
    })
    expect(fill).toBe('linearGradient')
  })
})
