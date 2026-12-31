import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('gradients in user space', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  // Counts the pixels that differ between the drawing and an SVG file
  const countChanged = (page, source) => page.evaluate(async source => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.clearSelection()
    const [before, after] = await Promise.all([source, svgCanvas.getSvgString()].map(async svg => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
      await image.decode()
      const context = new OffscreenCanvas(300, 200).getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, 300, 200).data
    }))
    let count = 0
    for (let i = 0; i < before.length; i += 4) {
      if ([0, 1, 2, 3].some(channel => Math.abs(before[i + channel] - after[i + channel]) > 12)) count++
    }
    return count
  }, source)

  const stops = '<stop offset="0" stop-color="red"/><stop offset="0.5" stop-color="yellow"/><stop offset="1" stop-color="blue"/>'
  const units = 'id="paint" gradientUnits="userSpaceOnUse"'
  const gradients = {
    linear: `<linearGradient ${units} x1="40" y1="30" x2="220" y2="90">${stops}</linearGradient>`,
    'linear, with a transform': `<linearGradient ${units} x1="40" y1="30" x2="220" y2="90" gradientTransform="matrix(.8 .2 -.1 1.1 5 8)">${stops}</linearGradient>`,
    'linear, with percentages': `<linearGradient ${units} x1="10%" y1="0%" x2="80%" y2="50%">${stops}</linearGradient>`,
    'linear, from a template': `<linearGradient id="base" gradientTransform="rotate(30 100 80)">${stops}</linearGradient><linearGradient ${units} href="#base" x1="40" y1="30" x2="220" y2="90"/>`,
    'linear, with the units of a template': `<linearGradient id="base" gradientUnits="userSpaceOnUse">${stops}</linearGradient><linearGradient id="paint" href="#base" x1="40" y1="30" x2="220" y2="90"/>`,
    radial: `<radialGradient ${units} cx="110" cy="80" r="90" fx="80" fy="100">${stops}</radialGradient>`,
    'radial, with a transform': `<radialGradient ${units} cx="0" cy="0" r="1" gradientTransform="matrix(90 20 0 40 110 80)">${stops}</radialGradient>`
  }
  const shapes = {
    'one shape': '<rect x="40" y="40" width="200" height="60" fill="url(#paint)"/>',
    'two shapes': '<rect x="40" y="40" width="80" height="60" fill="url(#paint)"/><path d="M130 60h110v70h-90z" fill="url(#paint)"/>',
    'a group': '<g fill="url(#paint)"><rect x="40" y="40" width="80" height="60"/><path d="M130 60h110v70h-90z"/><path d="M10 10h20v30h-20z" fill="green"/></g>',
    'links in a group': '<g fill="url(#paint)"><use href="#box" x="20" y="20"/><use href="#box" x="120" y="60"/></g>'
  }
  const box = '<rect id="box" x="20" y="20" width="80" height="60"/>'
  // A few pixels at the edges can differ
  const limit = 20

  const nested = {
    'a linear gradient': `<linearGradient ${units} x1="10%" x2="90%" y2="50%">${stops}</linearGradient>`,
    'a linear gradient without a place': `<linearGradient ${units}>${stops}</linearGradient>`,
    'a radial gradient': `<radialGradient ${units} cx="40%" r="60%" fx="30%">${stops}</radialGradient>`,
    'a template': `<linearGradient id="base" gradientUnits="userSpaceOnUse">${stops}</linearGradient><linearGradient id="paint" href="#base" x2="60%"/>`,
    'a pattern': '<pattern id="paint" patternUnits="userSpaceOnUse" width="25%" height="30%"><rect width="12" height="12" fill="green"/></pattern>',
    'a pattern with percentages in its shapes': '<pattern id="paint" patternUnits="userSpaceOnUse" width="20" height="20"><rect width="10%" height="10%" fill="green"/></pattern>',
    'a pattern from a template outside': ['<pattern id="paint" href="#base"/>', '<pattern id="base" patternUnits="userSpaceOnUse" width="25%" height="30%"><rect width="8" height="12" fill="blue"/></pattern>']
  }
  const symbolNested = {
    'a symbol': nested['a linear gradient'],
    'a symbol with a focal radius': `<radialGradient ${units} cx="40%" cy="50%" r="60%" fx="30%" fy="40%" fr="20%">${stops}</radialGradient>`,
    'a symbol with a pattern in percentages': '<pattern id="paint" patternUnits="userSpaceOnUse" width="25%" height="30%"><rect width="10%" height="10%" fill="green"/></pattern>',
    'a symbol from a template inside': nested['a template'],
    'a symbol from an encoded template inside': `<linearGradient id="base" gradientUnits="userSpaceOnUse">${stops}</linearGradient><linearGradient id="paint" href="#%62ase" x2="60%"/>`,
    'a symbol from a template outside': ['<linearGradient id="paint" href="#base" x2="60%"/>', `<linearGradient id="base" gradientUnits="userSpaceOnUse">${stops}</linearGradient>`],
    'a symbol with paint outside': ['', `<linearGradient id="paint" gradientUnits="userSpaceOnUse" x1="10%" x2="90%" y2="50%">${stops}</linearGradient>`],
    'a symbol with a pattern outside': ['', '<pattern id="paint" patternUnits="userSpaceOnUse" width="25%" height="30%"><rect width="10%" height="10%" fill="blue"/></pattern>'],
    'a symbol with a pattern from a template outside': ['<pattern id="paint" href="#base"/>', '<pattern id="base" patternUnits="userSpaceOnUse" width="25%" height="30%"><rect width="8" height="12" fill="blue"/></pattern>']
  }
  for (const [name, definitions, tag = 'svg'] of [...Object.entries(nested), ...Object.entries(symbolNested).map(([name, definitions]) => [name, definitions, 'symbol'])]) {
    const [paint, template = ''] = [definitions].flat()
    test(`keep percentages of a nested SVG when unlinking it (${name})`, async ({ page }) => {
      const linked = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
        <defs>${template}<${tag} id="nested" width="160" height="120" viewBox="0 0 80 60">${paint}<rect x="5" y="5" width="70" height="50" fill="url(#paint)"/></${tag}></defs>
        <g class="layer"><title>Layer 1</title><use id="instance" href="#nested" x="20" y="30"/></g>
      </svg>`
      await setSvgSource(page, linked)
      const opened = await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        const source = svgCanvas.getSvgString()
        svgCanvas.selectOnly([svgCanvas.getElement('instance')], true)
        return source
      })
      await page.locator('#tool_unlink_use').click()
      await expect(page.locator('#instance')).toHaveCount(0)
      expect(await countChanged(page, opened)).toBeLessThan(limit)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#instance')).toHaveCount(1)
      expect(await countChanged(page, opened)).toBeLessThan(limit)
    })
  }

  test('keep percentages of a symbol when a style sheet fills its shape', async ({ page }) => {
    const linked = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <defs><symbol id="nested" width="160" height="120" viewBox="0 0 80 60">
        <style>.shape{fill:url(#paint)}</style>
        <linearGradient ${units} x1="10%" x2="90%" y2="50%">${stops}</linearGradient>
        <rect class="shape" x="5" y="5" width="70" height="50"/>
      </symbol></defs>
      <g class="layer"><title>Layer 1</title><use id="instance" href="#nested" x="20" y="30"/></g>
    </svg>`
    await setSvgSource(page, linked)
    const opened = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const source = svgCanvas.getSvgString()
      svgCanvas.selectOnly([svgCanvas.getElement('instance')], true)
      return source
    })
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    expect(await countChanged(page, opened)).toBeLessThan(limit)
    await page.locator('#tool_undo').click()
    await expect(page.locator('#instance')).toHaveCount(1)
    expect(await countChanged(page, opened)).toBeLessThan(limit)
  })

  for (const [name, gradient] of Object.entries(gradients)) {
    test(`look the same after opening and unlinking (${name})`, async ({ page }) => {
      for (const [on, artwork] of Object.entries(shapes)) {
        const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
          <defs>${box}${gradient}</defs>
          <g class="layer"><title>Layer 1</title>${artwork}</g>
        </svg>`
        await setSvgSource(page, drawing)
        expect(await countChanged(page, drawing), `${on}, opened`).toBeLessThan(limit)

        const linked = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
          <defs>${box}<symbol id="symbol">${gradient}${artwork}</symbol></defs>
          <g class="layer"><title>Layer 1</title><use id="instance" href="#symbol" transform="translate(10 5) scale(.8)"/></g>
        </svg>`
        await setSvgSource(page, linked)
        await page.evaluate(() => {
          const { svgCanvas } = window.svgEditor
          svgCanvas.selectOnly([svgCanvas.getElement('instance')], true)
        })
        await page.locator('#tool_unlink_use').click()
        await expect(page.locator('#instance')).toHaveCount(0)
        expect(await countChanged(page, linked), `${on}, unlinked`).toBeLessThan(limit)
        await page.locator('#tool_undo').click()
        expect(await countChanged(page, linked), `${on}, undone`).toBeLessThan(limit)
      }
    })
  }

  test('an ellipse shows up in the fill picker', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
      <defs><radialGradient ${units} cx="140" cy="70" r="50">${stops}</radialGradient></defs>
      <g class="layer"><title>Layer 1</title>${shapes['one shape']}</g>
    </svg>`)
    const gradient = page.locator('#paint')
    await expect(gradient).toHaveAttribute('cx', '0.5')
    await expect(gradient).toHaveAttribute('r', '0.25')
    // One scale is 1, so the picker reads this as its own ellipse setting
    await expect(gradient).toHaveAttribute('gradientTransform', /^translate\(0 -[\d.]+\) scale\(1 3\.3333\d*\)$/)

    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.querySelector('#svgcontent rect')], true))
    await page.locator('#fill_color #picker').click()
    await expect(page.locator('#fill_color input[id$="_jGraduate_cx"]')).toHaveValue('0.5')
    // The setting ends at -100, so the picker shows the same ellipse as a larger circle made 70% narrower
    await expect(page.locator('#fill_color input[id$="_jGraduate_EllipInput"]')).toHaveValue('-70')
  })

  const placed = {
    'a nested SVG': paint => `<svg x="20" y="20" width="120" height="80"><defs>${paint}</defs><rect width="120" height="80" fill="url(#paint)"/></svg>`,
    'a nested SVG without defs': paint => `<svg x="20" y="20" width="120" height="80">${paint}<rect width="120" height="80" fill="url(#paint)"/></svg>`,
    'a symbol': paint => `<symbol id="symbol" viewBox="0 0 120 80">${paint}<rect width="120" height="80" fill="url(#paint)"/></symbol><use href="#symbol" width="120" height="80"/>`
  }
  for (const [place, name] of [
    ['a nested SVG', 'a nested SVG with a style sheet'],
    ['a nested SVG without defs', 'a nested SVG without defs with a style sheet'],
    ['a symbol', 'a symbol with a style sheet']
  ]) {
    placed[name] = paint => `<style>.tiled{fill:url(#paint)}</style>${placed[place](paint).replace('fill="url(#paint)"', 'class="tiled"')}`
  }
  for (const [name, place] of Object.entries(placed)) {
    test(`percentages in ${name} stay the same after opening`, async ({ page }) => {
      const pattern = '<pattern id="paint" patternUnits="userSpaceOnUse" width="50%" height="50%"><rect width="25%" height="25%" fill="red"/></pattern>'
      const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
        <defs>${box}</defs>
        <g class="layer"><title>Layer 1</title>${place(pattern)}</g>
      </svg>`
      await setSvgSource(page, drawing)
      expect(await countChanged(page, drawing)).toBeLessThan(limit)
    })
  }

  const hidden = {
    'a hidden layer': gradients.linear,
    'a nested SVG in a hidden layer': `<svg>${gradients.linear}</svg>`,
    'a symbol in a hidden layer': `<symbol>${gradients.linear}</symbol>`,
    'a nested SVG in a hidden layer, with a template,': `<svg><linearGradient id="template">${stops}</linearGradient>
      ${gradients.linear.replace(stops, '').replace('<linearGradient', '<linearGradient href="#template"')}</svg>`
  }
  for (const [name, content, shape = shapes['one shape']] of [
    ...Object.entries(hidden),
    ['a nested SVG in a hidden layer, with a style sheet,', hidden['a nested SVG in a hidden layer'],
      `<style>.filled{fill:url(#paint)}</style>${shapes['one shape'].replace('fill="url(#paint)"', 'class="filled"')}`]
  ]) {
    test(`a gradient in ${name} still fills a shape in another layer`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
        <g class="layer" display="none"><title>Hidden</title>${content}</g>
        <g class="layer"><title>Layer 1</title>${shape}</g>
      </svg>`)
      expect(await countChanged(page, `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">
        <defs>${gradients.linear}</defs>${shapes['one shape']}
      </svg>`)).toBeLessThan(limit)
    })
  }
})
