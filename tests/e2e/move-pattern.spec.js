import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('move a shape with a pattern', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const drawing = shape => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="400" height="300">
    <defs>
      <pattern id="dots" patternUnits="userSpaceOnUse" width="30" height="30"><rect width="15" height="10" fill="red"/></pattern>
      <pattern id="turned" xlink:href="#dots" patternTransform="rotate(30)"/>
      <pattern id="picture" width="1" height="1" patternContentUnits="objectBoundingBox"><rect width="0.5" height="0.3" fill="red"/></pattern>
      <pattern id="tiles" width="0.3" height="0.4" patternTransform="rotate(30)"><rect width="15" height="10" fill="red"/></pattern>
    </defs>
    <g class="layer"><title>Layer 1</title>${shape}</g>
  </svg>`

  const open = (page, shape) => setSvgSource(page, drawing(shape))

  // The picture of a drawing, by default of the one that would be saved
  const picture = (page, source) => page.evaluate(async source => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(source ?? window.svgEditor.svgCanvas.svgCanvasToString())}`
    await image.decode()
    const context = new OffscreenCanvas(400, 300).getContext('2d')
    context.drawImage(image, 0, 0)
    return [...context.getImageData(0, 0, 400, 300).data]
  }, source)

  const changedPixels = (before, after) => {
    let count = 0
    for (let i = 0; i < before.length; i += 4) {
      if ([0, 1, 2, 3].some(channel => Math.abs(before[i + channel] - after[i + channel]) > 128)) count++
    }
    return count
  }

  const move = (page, x, y) => page.evaluate(([x, y]) => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.selectOnly([document.getElementById('shape')], true)
    svgCanvas.moveSelectedElements(x * svgCanvas.getZoom(), y * svgCanvas.getZoom(), true)
  }, [x, y])

  const patterns = page => page.locator('#svgcontent pattern').count()

  for (const [name, shape] of Object.entries({
    'the fill of a rectangle': '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#dots)"/>',
    'the outline of a circle': '<circle id="shape" cx="110" cy="95" r="40" fill="none" stroke="url(#dots)" stroke-width="20"/>',
    'the fill and outline of a path': '<path id="shape" d="M60 60h100v70z" fill="url(#dots)" stroke="url(#dots)" stroke-width="20"/>',
    'a pattern with a transform': '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#turned)"/>',
    'a fill in the style attribute': '<rect id="shape" x="60" y="60" width="100" height="70" style="fill:url(#dots)"/>',
    'a fill and outline from a style sheet': '<style>#shape { fill: url(#dots); stroke: url(#turned) }</style><rect id="shape" x="60" y="60" width="100" height="70" stroke-width="20"/>',
    'a fill from a group': '<g fill="url(#dots)"><rect id="shape" x="60" y="60" width="100" height="70"/></g>'
  })) {
    test(`moves ${name}`, async ({ page }) => {
      await open(page, shape)
      const before = await picture(page)
      const count = await patterns(page)

      await move(page, 40, 20)
      expect(changedPixels(await picture(page), await moved(before, 40, 20))).toBeLessThan(30)
      const added = await patterns(page)
      await move(page, 10, 30)
      expect(changedPixels(await picture(page), await moved(before, 50, 50))).toBeLessThan(30)
      // The second move does not add more
      expect(await patterns(page)).toBe(added)

      await page.locator('#tool_undo').click()
      expect(changedPixels(await picture(page), await moved(before, 40, 20))).toBeLessThan(30)
      await page.locator('#tool_undo').click()
      expect(changedPixels(await picture(page), before)).toBe(0)
      expect(await patterns(page)).toBe(count)
      await page.locator('#tool_redo').click()
      expect(changedPixels(await picture(page), await moved(before, 40, 20))).toBeLessThan(30)
    })
  }

  // The same pixels, a whole number of pixels further
  const moved = (pixels, x, y) => {
    const result = new Array(pixels.length).fill(0)
    for (let row = 0; row + y < 300; row++) {
      for (let column = 0; column + x < 400; column++) {
        for (let channel = 0; channel < 4; channel++) {
          result[((row + y) * 400 + column + x) * 4 + channel] = pixels[(row * 400 + column) * 4 + channel]
        }
      }
    }
    return result
  }

  test('flips the pattern', async ({ page }) => {
    const shape = '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#dots)"/>'
    await open(page, shape)
    // Mirroring the pixels instead can differ at the edges of the pattern (Firefox)
    const mirrored = await picture(page, drawing(`<g transform="matrix(-1 0 0 1 220 0)">${shape}</g>`))
    expect(changedPixels(await picture(page), mirrored)).toBeGreaterThan(500)
    await page.locator('#shape').click()
    await page.locator('#tool_flip_h').click()
    expect(changedPixels(await picture(page), mirrored)).toBe(0)
  })

  test('flips the pattern of a shape with a dashed outline', async ({ page }) => {
    const shape = '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#dots)" stroke="#000" stroke-width="6" stroke-dasharray="40 25 10 15"/>'
    await open(page, shape)
    const before = await picture(page)
    const mirrored = await picture(page, drawing(`<g transform="matrix(-1 0 0 1 220 0)">${shape}</g>`))
    expect(changedPixels(before, mirrored)).toBeGreaterThan(500)
    await page.locator('#shape').click()
    await page.locator('#tool_flip_h').click()
    expect(changedPixels(await picture(page), mirrored)).toBeLessThan(30)
    await page.locator('#tool_undo').click()
    expect(changedPixels(await picture(page), before)).toBe(0)
  })

  for (const [name, shape] of Object.entries({
    'a picture in a rectangle': '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#picture)"/>',
    'a picture in a path': '<path id="shape" d="M60 60h100v70z" fill="url(#picture)"/>',
    'a picture in a rotated path': '<path id="shape" d="M60 60h100v70h-100z" fill="url(#picture)" transform="rotate(40 110 95)"/>',
    'tiles with a transform': '<rect id="shape" x="60" y="60" width="100" height="70" fill="url(#tiles)"/>'
  })) {
    test(`flips and moves ${name} in fractions of the shape`, async ({ page }) => {
      await open(page, shape)
      const before = await picture(page)
      const mirrored = await picture(page, drawing(`<g transform="matrix(-1 0 0 1 220 0)">${shape}</g>`))
      expect(changedPixels(before, mirrored)).toBeGreaterThan(500)
      // Turned tiles differ a little at their edges
      await page.locator('#shape').click()
      await page.locator('#tool_flip_h').click()
      expect(changedPixels(await picture(page), mirrored)).toBeLessThan(100)

      await move(page, 40, 20)
      expect(changedPixels(await picture(page), await moved(mirrored, 40, 20))).toBeLessThan(100)
      await page.locator('#tool_undo').click()
      await page.locator('#tool_undo').click()
      expect(changedPixels(await picture(page), before)).toBe(0)
    })
  }

  test('keeps a flipped picture in the shape when resizing it', async ({ page }) => {
    const shape = width => `<rect id="shape" x="60" y="60" width="${width}" height="70" fill="url(#picture)"/>`
    await open(page, shape(100))
    await page.locator('#shape').click()
    await page.locator('#tool_flip_h').click()
    const grip = await page.locator('#selectorGrip_resize_e').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + grip.width / 2 + 60, grip.y + grip.height / 2, { steps: 3 })
    await page.mouse.up()
    const width = Number(await page.locator('#shape').getAttribute('width'))
    expect(width).toBeGreaterThan(140)
    const mirrored = await picture(page, drawing(`<g transform="matrix(-1 0 0 1 ${120 + width} 0)">${shape(width)}</g>`))
    // Firefox can round the edge of the pattern by a pixel
    expect(changedPixels(await picture(page), mirrored)).toBeLessThan(100)
  })

  const rect = (id, x) => `<rect id="${id}" class="a" x="${x}" y="60" width="100" height="70"/>`
  for (const [name, start] of Object.entries({
    'a group': '<g fill="url(#turned)">',
    'a style sheet': '<style>.a { fill: url( #turned ) }</style><g>',
    'an important rule': "<style>.a { fill: url('#dots') !important }</style><g>"
  })) {
    test(`moves one of two shapes with a pattern from ${name}`, async ({ page }) => {
      // What is drawn on either side of x = 180
      const half = (pixels, right) => pixels.map((value, i) => (i % 1600 >= 720) === right ? value : 0)
      await open(page, `${start}${rect('shape', 60)}${rect('other', 200)}</g>`)
      const before = await picture(page)
      await move(page, 10, 20)
      const after = await picture(page)
      expect(changedPixels(half(after, false), moved(half(before, false), 10, 20))).toBeLessThan(30)
      expect(changedPixels(half(after, true), half(before, true))).toBe(0)
    })
  }

  test('leaves other shapes alone when the drawing itself has the pattern', async ({ page }) => {
    await open(page, `${rect('shape', 60)}${rect('other', 200)}`)
    const transform = await page.evaluate(() => {
      const { svgCanvas } = window.svgEditor
      svgCanvas.getSvgContent().setAttribute('fill', 'url(#turned)')
      svgCanvas.selectOnly([document.getElementById('shape')], true)
      svgCanvas.moveSelectedElements(10, 20, true)
      return document.getElementById('turned').getAttribute('patternTransform')
    })
    expect(transform).toBe('rotate(30)')
    await expect(page.locator('#shape')).toHaveAttribute('fill', /^url/)
  })

  test('keeps a pattern that another shape refers to with an escape', async ({ page }) => {
    await open(page, `<style>#other { fill: url(#\\74 urned) }</style>
      <rect id="other" x="200" y="60" width="100" height="70"/>
      <rect id="shape" x="60" y="60" width="100" height="70" fill="url(#turned)"/>`)
    const count = await patterns(page)
    await move(page, 7, 11)
    expect(await patterns(page)).toBe(count + 1)
    await expect(page.locator('#turned')).toHaveAttribute('patternTransform', 'rotate(30)')
  })
})
