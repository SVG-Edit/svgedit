import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test.describe('move a clipped or masked shape', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  // The area of the document that has paint: left, top, width, height
  const paintedArea = page => page.evaluate(async () => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(window.svgEditor.svgCanvas.svgCanvasToString())}`
    await image.decode()
    const context = new OffscreenCanvas(400, 300).getContext('2d')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 400, 300)
    const xs = []
    const ys = []
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 128) continue
      const pixel = (i - 3) / 4
      xs.push(pixel % 400)
      ys.push(Math.floor(pixel / 400))
    }
    const [left, top] = [xs, ys].map(values => values.reduce((a, b) => Math.min(a, b)))
    const [right, bottom] = [xs, ys].map(values => values.reduce((a, b) => Math.max(a, b)))
    return [left, top, right - left + 1, bottom - top + 1]
  })

  const drag = async (page, from, by) => {
    const origin = await page.locator('#svgcontent .layer').evaluate(layer => {
      const { e, f } = layer.getScreenCTM()
      return [e, f]
    })
    const [x, y] = from.map((value, axis) => value + origin[axis])
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + by[0] / 2, y + by[1] / 2)
    await page.mouse.move(x + by[0], y + by[1])
    await page.mouse.up()
  }

  const shapes = {
    'a second filter with an encoded fragment': '<defs><filter id="crop" filterUnits="userSpaceOnUse" x="80" y="70" width="60" height="50"><feOffset/></filter></defs><rect id="shape" x="60" y="60" width="100" height="60" style="filter: brightness(1) url(#cr%6Fp)"/>',
    'a rectangle cropped by a filter region': '<defs><filter id="crop" filterUnits="userSpaceOnUse" x="80" y="70" width="60" height="50"><feOffset/></filter></defs><rect id="shape" x="60" y="60" width="100" height="60" filter="url(#crop)"/>',
    'a rectangle with a clip path': '<rect id="shape" x="60" y="60" width="100" height="60" clip-path="url(#clip)"/>',
    'a clip path in the style attribute': '<rect id="shape" x="60" y="60" width="100" height="60" style="clip-path:url(#clip)"/>',
    'a clip path from a style sheet': '<style>#shape { clip-path: url(#clip) }</style><rect id="shape" x="60" y="60" width="100" height="60"/>',
    'a rectangle with a mask from a style sheet': '<style>#shape { mask: url(#mask) }</style><rect id="shape" x="60" y="60" width="100" height="60"/>',
    'a clip path in a group': '<g><rect id="shape" x="60" y="60" width="100" height="60" clip-path="url(#clip)"/></g>',
    'a rotated polygon with a clip path': '<polygon id="shape" points="60,60 160,60 160,120 60,120" transform="rotate(20 110 90)" clip-path="url(#clip)"/>',
    'a path with a mask': '<path id="shape" d="M60 60h100v60h-100z" mask="url(#mask)"/>'
  }
  for (const [name, shape] of Object.entries(shapes)) {
    test(`keeps ${name} the same`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <defs>
          <clipPath id="clip"><rect x="80" y="70" width="40" height="30"/></clipPath>
          <mask id="mask" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="300"><rect x="80" y="70" width="40" height="30" fill="white"/></mask>
        </defs>
        <g class="layer"><title>Layer 1</title>${shape}</g>
      </svg>`)
      const [left, top, width, height] = await paintedArea(page)
      const movedBy = (x, y) => [left + x, top + y, width, height]

      await drag(page, [100, 85], [50, 40])
      expect(await paintedArea(page)).toEqual(movedBy(50, 40))
      await drag(page, [150, 125], [30, 20])
      expect(await paintedArea(page)).toEqual(movedBy(80, 60))

      await page.locator('#tool_undo').click()
      expect(await paintedArea(page)).toEqual(movedBy(50, 40))
      await page.locator('#tool_undo').click()
      expect(await paintedArea(page)).toEqual(movedBy(0, 0))
      await page.locator('#tool_redo').click()
      expect(await paintedArea(page)).toEqual(movedBy(50, 40))
    })
  }
})
