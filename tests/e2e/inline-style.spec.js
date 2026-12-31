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

  test('request no other file through a variable of the style sheet', async ({ page }) => {
    const requests = []
    await page.route('https://example.com/**', route => {
      requests.push(route.request().url())
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    })
    const names = ['clip-path', 'fill', 'filter', 'marker-start', 'mask', 'stroke']
    const initial = names.map(name => /fill|stroke/.test(name) ? 'rgb(255, 0, 0)' : 'none')
    const url = 'url(https://example.com/a.svg#b)'
    const cases = [
      [`:root { --a: ${url} }`, 'var(--a)'],
      [`:root { --b: ${url}; --a: var(--b) }`, 'var(--a)'],
      [`:root { --b: ${url} }`, 'var(--none, var(--b))'],
      [String.raw`:root { --a: u\72l(https://example.com/a.svg#b) }`, String.raw`v\61r(--a)`],
      [`@property --a { syntax: "*"; inherits: true; initial-value: ${url} }`, 'var(--a)'],
      [`@function --a() { result: ${url} }`, '--a()'],
      ['', `var(--none, ${url})`]
    ]
    const check = async () => {
      expect(await page.locator('#svgcontent path').evaluate((path, names) => {
        const style = getComputedStyle(path)
        return names.map(name => style.getPropertyValue(name))
      }, names)).toEqual(initial)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    }
    for (const [sheet, value] of cases) {
      const svg = drawing(`<style>path { fill: red; stroke: red; ${names.filter(name => !/fill|stroke/.test(name)).map(name => `${name}: none`).join('; ')} } ${sheet}</style>`,
        `<path d="M10 10h90v90h-90z" style="${names.map(name => `${name}: ${value}`).join('; ')}"/>`)
      await setSvgSource(page, svg)
      await check()
      await setSvgSource(page, await source(page))
      await check()
      await setSvgSource(page, drawing('', ''))
      await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg), svg)
      await check()
    }
    expect(requests).toEqual([])
  })

  test('keep a variable that refers to a part of the drawing', async ({ page }) => {
    const svg = drawing('<style>:root { --paint: url(#fade); --edge: blue } rect { fill: red; stroke: red }</style>', `
      <defs><linearGradient id="fade"><stop stop-color="teal"/></linearGradient></defs>
      <rect id="shape" width="50" height="50" style="fill:var(--paint);stroke:var(--edge)"/>`)
    const shape = page.locator('#svgcontent #shape')
    await setSvgSource(page, svg)
    for (const reopen of [false, true]) {
      if (reopen) await setSvgSource(page, await source(page))
      await expect(shape).toHaveCSS('fill', /#fade/)
      await expect(shape).toHaveCSS('stroke', 'rgb(0, 0, 255)')
    }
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

test('inline CSS path data stays editable after opening and saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <path id="triangle" style="d: path('M10 10 H90 V70 Z'); fill: teal"/>
  </svg>`)
  const path = page.locator('#svgcontent #triangle')
  const check = async () => {
    await expect(path).toHaveAttribute('d', /^m/i)
    expect(await path.evaluate(node => node.getTotalLength())).toBeCloseTo(240)
  }
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})

test('a path edit overrides a competing stylesheet before and after saving', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100">
    <style>#locked { d: path("M40 20H80") }</style>
    <path id="locked" style="d: path('M40 20H230') !important; stroke: black"/>
  </svg>`)
  const path = page.locator('#svgcontent #locked')
  const length = () => path.evaluate(node => node.getTotalLength())
  expect(await length()).toBeCloseTo(190)
  await path.evaluate(node => node.setAttribute('d', 'M40 20H254'))
  await expect.poll(length).toBeCloseTo(214)
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  expect(await length()).toBeCloseTo(214)
})

test('inline d: none keeps fallback path geometry hidden across saves', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <path id="hiddenPath" d="M10 10H90V70Z" style="d: none"/>
    <path id="uppercase" d="M20 20H80V60Z" style="d: NONE !important"/>
  </svg>`)
  const path = page.locator('#svgcontent #hiddenPath')
  const check = async () => {
    await expect(path).toHaveCSS('d', 'none')
    await expect(page.locator('#svgcontent #uppercase')).toHaveCSS('d', 'none')
    await expect(page.locator('#svgcontent #uppercase')).toHaveAttribute('d', /^m/i)
    await expect(path).toHaveAttribute('d', /^m/i)
  }
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
