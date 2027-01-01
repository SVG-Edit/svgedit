import { test, expect } from './fixtures.js'
import { clickDrawing, setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('unlink a use of a shape', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  const unlink = async (page, artwork) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <g class="layer"><title>Layer 1</title>${artwork}</g>
    </svg>`)
    await page.locator('#instance').click()
    await page.locator('#tool_unlink_use').click()
    await expect(page.locator('#instance')).toHaveCount(0)
  }

  test('keeps the shape and leaves a copy in place of the use', async ({ page }) => {
    await unlink(page, `<rect id="shape" x="20" y="20" width="60" height="40"/>
      <use id="instance" href="#shape" x="100" y="50" fill="blue"/>`)

    const shapes = page.locator('#svgcontent .layer > rect')
    const expectUnlinked = async () => {
      await expect(shapes).toHaveCount(2)
      await expect(shapes.first()).toHaveAttribute('id', 'shape')
      await expect(shapes.last()).not.toHaveAttribute('id', 'shape')
      await expect(shapes.last()).toHaveAttribute('x', '120')
      await expect(shapes.last()).toHaveAttribute('y', '70')
      await expect(shapes.last()).toHaveCSS('fill', 'rgb(0, 0, 255)')
    }
    await expectUnlinked()

    await page.locator('#tool_undo').click()
    await expect(page.locator('#instance')).toHaveAttribute('href', '#shape')
    await expect(page.locator('#instance')).toBeVisible()
    await expect(shapes).toHaveCount(1)

    await page.locator('#tool_redo').click()
    await expect(page.locator('#instance')).toHaveCount(0)
    await expectUnlinked()
  })

  test('keeps a group with its own look', async ({ page }) => {
    await unlink(page, `<g id="shape" transform="translate(20 10)" opacity="0.5" fill="green">
        <rect x="20" y="20" width="60" height="40"/>
      </g>
      <use id="instance" href="#shape" x="100" y="50"/>`)

    const groups = page.locator('#svgcontent .layer > g')
    await expect(groups).toHaveCount(2)
    await expect(groups.locator('rect')).toHaveCount(2)
    await expect(groups.last()).toHaveAttribute('opacity', '0.5')
    await expect(groups.last()).toHaveAttribute('fill', 'green')
    const [original, copy] = await groups.locator('rect').evaluateAll(
      rects => rects.map(rect => rect.getBoundingClientRect().toJSON())
    )
    expect(copy.x - original.x).toBeCloseTo(100, 1)
    expect(copy.y - original.y).toBeCloseTo(50, 1)
    expect(copy.width).toBeCloseTo(original.width, 1)
  })

  test('keeps a text', async ({ page }) => {
    await unlink(page, `<text id="shape" x="40" y="60" font-size="30">Hello</text>
      <use id="instance" href="#shape" x="100" y="50"/>`)

    await expect(page.locator('#svgcontent .layer > text')).toHaveText(['Hello', 'Hello'])
  })

  // Draws the document without the editor around it, and counts the pixels
  // that differ from the first drawing. The first drawing counts its own pixels.
  const countChanged = page => page.evaluate(async () => {
    const { svgCanvas } = window.svgEditor
    svgCanvas.clearSelection()
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(svgCanvas.getSvgString())}`
    await image.decode()
    const context = new OffscreenCanvas(400, 300).getContext('2d')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 400, 300)
    const before = window.firstDrawing ?? new Uint8ClampedArray(data.length)
    window.firstDrawing ??= data
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if ([0, 1, 2, 3].some(channel => Math.abs(before[i + channel] - data[i + channel]) > 30)) count++
    }
    return count
  })

  const defs = `<path id="shape" d="M20 20h60v40h-60z"/>
    <path id="inheriting" d="M20 20h60v40h-60z" style="fill:inherit"/>
    <symbol id="symbol"><path d="M20 20h60v40h-60z"/></symbol>
    <symbol id="styled" stroke="red" stroke-width="6" opacity="0.5"><path d="M20 20h60v40h-60z"/></symbol>
    <symbol id="opaque" opacity="2"><path d="M20 20h60v40h-60z"/></symbol>
    <symbol id="filtered" filter="url(#own)"><filter id="own"><feGaussianBlur stdDeviation="4"/></filter><path d="M20 20h60v40h-60z"/></symbol>
    <linearGradient id="gradient"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="4"/></filter>`

  const looks = [
    ['the outline of a use of a shape', 'href="#shape" fill="none" stroke="red" stroke-width="8" stroke-dasharray="6 3"'],
    ['an outline from the style attribute', 'href="#shape" style="stroke:red;stroke-width:6"'],
    ['the fill opacity', 'href="#shape" fill="red" fill-opacity="0.3"'],
    ['the filter of a use of a shape', 'href="#shape" fill="red" filter="url(#blur)"'],
    ['the opacity of a use of a shape', 'href="#shape" fill="blue"', 0.5],
    ['a gradient and an outline', 'href="#shape" fill="url(#gradient)" stroke="black" stroke-width="5"'],
    ['the color for a shape that asks to inherit it', 'href="#inheriting" fill="red"'],
    ['the outline of a use of a symbol', 'href="#symbol" fill="none" stroke="red" stroke-width="8"'],
    ['the filter of a use of a symbol', 'href="#symbol" filter="url(#blur)"'],
    ['the opacity of a use of a symbol', 'href="#symbol" fill="blue"', 0.5],
    ['the opacity for a symbol with one above 1', 'href="#opaque"', 0.5],
    ['a filter that is inside the symbol', 'href="#filtered"'],
    ['the look of a symbol over that of its use', 'href="#styled" stroke-width="2"', 0.5]
  ]
  for (const [name, attributes, opacity] of looks) {
    test(`keeps ${name}`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <g class="layer"><title>Layer 1</title><use id="instance" x="100" y="50" ${attributes}/></g>
        <defs>${defs}</defs>
      </svg>`)
      await clickDrawing(page, 150, 90)
      if (opacity) {
        await page.evaluate(value => window.svgEditor.svgCanvas.setOpacity(value), opacity)
      }
      expect(await countChanged(page)).toBeGreaterThan(500)

      await clickDrawing(page, 150, 90)
      await page.locator('#tool_unlink_use').click()
      await expect(page.locator('#instance')).toHaveCount(0)
      expect(await countChanged(page)).toBe(0)

      await page.locator('#tool_undo').click()
      await expect(page.locator('#instance')).toHaveCount(1)
      expect(await countChanged(page)).toBe(0)

      await page.locator('#tool_redo').click()
      await expect(page.locator('#instance')).toHaveCount(0)
      expect(await countChanged(page)).toBe(0)
    })
  }
})
