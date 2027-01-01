import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('move, flip and resize a shape with a gradient', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const stops = '<stop offset="0" stop-color="red"/><stop offset="0.5" stop-color="yellow"/><stop offset="1" stop-color="blue"/>'
  const drawing = shape => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <defs>
      <linearGradient id="user" gradientUnits="userSpaceOnUse" x1="60" y1="60" x2="160" y2="130">${stops}</linearGradient>
      <linearGradient id="percent" gradientUnits="userSpaceOnUse" x1="15%" x2="40%">${stops}</linearGradient>
      <radialGradient id="round" gradientUnits="userSpaceOnUse" cx="20%" cy="25%" r="20%" gradientTransform="rotate(5)">${stops}</radialGradient>
      <linearGradient id="box" gradientTransform="rotate(20)">${stops}</linearGradient>
      <pattern id="dots" patternUnits="userSpaceOnUse" width="30" height="30"><rect width="15" height="10" fill="red"/></pattern>
    </defs>
    <g class="layer"><title>Layer 1</title>${shape}</g>
  </svg>`

  // How many pixels of the saved drawing differ from those of another one
  const difference = (page, expected) => page.evaluate(async expected => {
    const [actual, wanted] = await Promise.all([window.svgEditor.svgCanvas.svgCanvasToString(), expected].map(async source => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(source)}`
      await image.decode()
      const context = new OffscreenCanvas(400, 300).getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, 400, 300).data
    }))
    let count = 0
    for (let i = 0; i < actual.length; i += 4) {
      if ([0, 1, 2, 3].some(channel => Math.abs(actual[i + channel] - wanted[i + channel]) > 64)) count++
    }
    return count
  }, expected)

  const expectDrawing = async (page, shape, transform) => {
    expect(await difference(page, drawing(`<g transform="${transform}">${shape}</g>`))).toBeLessThan(40)
  }

  const change = (page, name, ...args) => page.evaluate(([name, args]) => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas[name](...args)
  }, [name, args])

  const gradients = page => page.locator('#svgcontent').locator('linearGradient, radialGradient').count()

  const box = 'id="shape" x="60" y="60" width="100" height="70"'
  for (const [name, shape] of Object.entries({
    'a gradient with an uppercase URL function': `<rect ${box} fill="URL(#box)"/>`,
    'a gradient with an escaped template reference': `<defs><linearGradient id="linked" href="#%62ox"/></defs><rect ${box} fill="url(#linked)"/>`,
    'a level line': '<line id="shape" x1="60" y1="95" x2="160" y2="95" stroke="url(#user)" stroke-width="20"/>',
    'a gradient in percent': `<rect ${box} fill="url(#percent)"/>`,
    'the fill and outline of an ellipse': '<ellipse id="shape" cx="110" cy="95" rx="50" ry="35" fill="url(#round)" stroke="url(#percent)" stroke-width="12"/>',
    'a gradient from a group': `<g fill="url(#user)"><rect ${box}/></g>`,
    'a gradient from a style sheet': `<style>#shape { fill: url(#user) }</style><rect ${box}/>`,
    'a gradient in fractions of the shape from a group': `<g fill="url(#box)"><rect ${box}/></g>`
  })) {
    test(`keeps ${name} in place on the shape`, async ({ page }) => {
      await setSvgSource(page, drawing(shape))
      const zoom = await page.evaluate(() => window.svgEditor.svgCanvas.getZoom())
      // Saving takes out the gradients that are not in use
      await expectDrawing(page, shape, '')
      const count = await gradients(page)

      await change(page, 'moveSelectedElements', 40 * zoom, 20 * zoom, true)
      await expectDrawing(page, shape, 'translate(40 20)')
      const added = await gradients(page)
      await change(page, 'moveSelectedElements', 10 * zoom, 30 * zoom, true)
      await expectDrawing(page, shape, 'translate(50 50)')
      // The second move does not add more
      expect(await gradients(page)).toBe(added)

      await change(page, 'flipSelectedElements', -1, 1)
      await expectDrawing(page, shape, 'matrix(-1 0 0 1 270 50)')

      for (const transform of ['translate(50 50)', 'translate(40 20)', '']) {
        await page.locator('#tool_undo').click()
        await expectDrawing(page, shape, transform)
      }
      expect(await gradients(page)).toBe(count)
      for (const transform of ['translate(40 20)', 'translate(50 50)', 'matrix(-1 0 0 1 270 50)']) {
        await page.locator('#tool_redo').click()
        await expectDrawing(page, shape, transform)
      }
    })
  }

  for (const [paint, angle] of [['fill', 30], ['stroke', -130]]) {
    test(`reorienting a path keeps its radial ${paint} through undo and redo`, async ({ page }) => {
      const source = drawing(`<defs>
        <radialGradient id="base" cx=".35" cy=".45" fx=".28" r=".65"
          gradientTransform="translate(.1 .2) scale(.8 .65)">${stops}</radialGradient>
        <radialGradient id="paint" href="#base"/>
      </defs>
      <path id="shape" d="M100 100h180v80h-180z" transform="rotate(${angle} 190 140)"
        ${paint}="url(#paint)" stroke-width="16"/>`)
      await setSvgSource(page, source)
      const shape = page.locator('#shape')
      await shape.click()
      await page.locator('#tool_reorient').click()
      await expect(shape).not.toHaveAttribute('transform')
      expect(await difference(page, source)).toBeLessThan(40)
      await page.locator('#tool_undo').click()
      await expect(shape).toHaveAttribute(paint, 'url(#paint)')
      expect(await difference(page, source)).toBeLessThan(40)
      await page.locator('#tool_redo').click()
      await expect(shape).not.toHaveAttribute('transform')
      expect(await difference(page, source)).toBeLessThan(40)
    })
  }

  for (const [name, style] of [
    ['a parent', '<g fill="url(#paint)">'],
    ['a style sheet', '<style>#shape {fill:url(#paint) !important}</style><g>']
  ]) {
    test(`reorienting a path keeps the radial fill from ${name}`, async ({ page }) => {
      const source = drawing(`<defs><radialGradient id="paint" cx=".2" cy=".4" r=".65">${stops}</radialGradient></defs>
        ${style}<path id="shape" d="M100 100h180v80h-180z" transform="rotate(30 190 140)"/></g>`)
      await setSvgSource(page, source)
      const shape = page.locator('#shape')
      const originalStyle = await shape.getAttribute('style')
      await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.selectOnly([document.getElementById('shape')], true)
        svgCanvas.pathActions.reorient()
      })
      expect(await difference(page, source)).toBeLessThan(40)
      await page.locator('#tool_undo').click()
      expect(await shape.getAttribute('style')).toBe(originalStyle)
      await expect(shape).not.toHaveAttribute('fill')
      expect(await difference(page, source)).toBeLessThan(40)
      await page.locator('#tool_redo').click()
      expect(await difference(page, source)).toBeLessThan(40)
    })
  }

  test('reopening a reoriented path keeps the colors of its inherited linear gradient', async ({ page }) => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="280">
      <defs><linearGradient id="paint" gradientTransform="rotate(30 .5 .5)">
        <stop id="cold"/><stop id="hot" offset="1"/>
      </linearGradient></defs>
      <style>#cold {stop-color:red} #hot {stop-color:blue}</style>
      <g fill="url(#paint)"><path id="shape" transform="rotate(90 160 135)" d="M90 95h140v80h-140Z"/></g>
    </svg>`
    await setSvgSource(page, source)
    await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.pathActions.reorient()
    })
    await page.locator('#tool_undo').click()
    await page.locator('#tool_redo').click()
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(page.locator('#shape')).not.toHaveAttribute('transform')
    expect(await difference(page, source)).toBeLessThan(40)
  })

  test('reorienting twice reuses the original radial stops', async ({ page }) => {
    await setSvgSource(page, drawing(`<defs><radialGradient id="paint" cx=".3">${stops}</radialGradient></defs>
      <path id="shape" d="M100 100h180v80h-180z" fill="url(#paint)"/>`))
    const href = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      const shape = document.getElementById('shape')
      for (const angle of [30, 60]) {
        shape.setAttribute('transform', `rotate(${angle} 190 140)`)
        svgCanvas.selectOnly([shape], true)
        svgCanvas.pathActions.reorient()
      }
      return svgCanvas.getRefElem(shape.getAttribute('fill')).getAttribute('href')
    })
    expect(href).toBe('#paint')
  })

  for (const paint of ['percent', 'box', 'dots']) {
    test(`flips a rotated path with the paint "${paint}"`, async ({ page }) => {
      const shape = `<path id="shape" d="M60 60h100v70h-60z" fill="url(#${paint})" transform="rotate(30 110 95)"/>`
      await setSvgSource(page, drawing(shape))
      await change(page, 'flipSelectedElements', 1, -1)
      await expectDrawing(page, shape, 'matrix(1 0 0 -1 0 190)')
      await change(page, 'flipSelectedElements', 1, -1)
      await expectDrawing(page, shape, '')
    })
  }

  test('keeps the gradient of a moved copy when saving', async ({ page }) => {
    await setSvgSource(page, drawing(`<style>.a { fill: url(#user) }</style><rect class="a" ${box}/>`))
    await change(page, 'moveSelectedElements', 40, 20, true)
    const saved = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.cloneSelectedElements(0, 0)
      const [copy] = svgCanvas.getSelectedElements()
      svgCanvas.moveSelectedElements(30, 50, true)
      svgCanvas.getSvgString()
      const id = getComputedStyle(copy).fill.match(/#([^")]+)/)[1]
      return { isCopy: copy.id !== 'shape', id, exists: Boolean(document.getElementById(id)) }
    })
    expect(saved.isCopy).toBe(true)
    expect(saved.id).not.toBe('user')
    expect(saved.exists).toBe(true)
  })

  test('leaves the gradient of another shape alone', async ({ page }) => {
    const other = '<rect x="200" y="60" width="100" height="70" fill="url(#percent)"/>'
    const shape = `<rect ${box} fill="url(#percent)"/>`
    await setSvgSource(page, drawing(shape + other))
    await change(page, 'flipSelectedElements', -1, 1)
    expect(await difference(page, drawing(`<g transform="matrix(-1 0 0 1 220 0)">${shape}</g>${other}`))).toBeLessThan(40)
  })

  test('resizes the gradient with the shape', async ({ page }) => {
    const shape = `<rect ${box} fill="url(#percent)"/>`
    await setSvgSource(page, drawing(shape))
    await page.locator('#shape').click()
    const grip = await page.locator('#selectorGrip_resize_e').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + grip.width / 2 + 60, grip.y + grip.height / 2, { steps: 3 })
    await page.mouse.up()
    const width = Number(await page.locator('#shape').getAttribute('width'))
    expect(width).toBeGreaterThan(140)
    await expectDrawing(page, shape, `translate(60 0) scale(${width / 100} 1) translate(-60 0)`)
  })
})
