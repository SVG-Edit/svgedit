import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

// jsPDF stores these opaque 80 by 40 drawings as uncompressed RGB.
// Check the page uses the image before sampling its pixels.
const pdfImageStart = pdf => {
  const content = pdf.toString('latin1')
  expect(content).toContain('/I0 Do')
  const image = content.match(/\/Subtype \/Image\s+\/Width 80\s+\/Height 40\s+\/ColorSpace \/DeviceRGB[^>]*>>\s*stream\r?\n/)
  expect(image).toBeTruthy()
  return image.index + image[0].length
}

test.describe('Export', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  test('a dashed line and a blurred edge render without missing-feature warnings', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60">
        <defs><filter id="soft"><feGaussianBlur stdDeviation="3"/></filter></defs>
        <path d="M0 10H80" stroke="red" stroke-width="4" stroke-dasharray="10 10"/>
        <rect x="20" y="25" width="40" height="30" filter="url(#soft)"/>
      </svg>`)
      const { datauri, bloburl, issues, issueCodes } = await canvas.rasterExport('PNG', 1)
      URL.revokeObjectURL(bloburl)
      const image = new Image()
      image.src = datauri
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
      return { dash: alpha(5, 10), gap: alpha(15, 10), edge: alpha(19, 40), issues, issueCodes }
    })
    expect(result.dash).toBe(255)
    expect(result.gap).toBe(0)
    expect(result.edge).toBeGreaterThan(0)
    expect(result.edge).toBeLessThan(255)
    expect(result.issueCodes).toEqual([])
    expect(result.issues).toEqual([])
    const notice = page.locator('se-elix-alert-dialog')
    await expect(notice).toContainText('save this image as a PNG file')
    await expect(notice).not.toContainText('Also note the following issues')
  })

  test('raster export prefers SVG 2 href over the XLink fallback', async ({ page }) => {
    const pixel = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${color}"/></svg>`
    await page.route('**/fallback.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: pixel('red') }))
    await page.route('**/current.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: pixel('blue') }))
    const colors = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      const root = canvas.getSvgContent()
      for (const x of [0, 8]) {
        const image = document.createElementNS(root.namespaceURI, 'image')
        image.setAttribute('x', x)
        image.setAttribute('width', 8)
        image.setAttribute('height', 8)
        image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', 'fallback.svg')
        if (x === 0) image.setAttribute('href', 'current.svg')
        root.append(image)
      }
      const result = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
      URL.revokeObjectURL(result.bloburl)
      const png = new Image()
      png.src = result.datauri
      await png.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(png, 0, 0)
      return [4, 12].map(x => Array.from(ctx.getImageData(x, 4, 1, 1).data))
    })
    expect(colors).toEqual([[0, 0, 255, 255], [255, 0, 0, 255]])
  })

  test('PNG and PDF follow Undo between projects with the same relative image name', async ({ page }) => {
    await page.route('**/tile.svg', route => {
      const color = new URL(route.request().url()).pathname === '/first/tile.svg' ? 'red' : 'blue'
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="${color}"/></svg>`
      })
    })
    for (const folder of ['first', 'second']) {
      await page.evaluate(folder => {
        history.pushState(null, '', '/' + folder + '/')
        window.svgEditor.svgCanvas.setSvgString('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><image width="80" height="40" href="tile.svg"/></svg>')
      }, folder)
      await page.waitForFunction(() => window.svgEditor.svgCanvas.getEncodableImages('tile.svg'))
    }
    // Undo restores the drawing. The host page is still under /second/.
    for (const action of ['undo', 'redo']) {
      const result = await page.evaluate(async action => {
        const canvas = window.svgEditor.svgCanvas
        canvas.undoMgr[action]()
        const png = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
        URL.revokeObjectURL(png.bloburl)
        const image = new Image()
        image.src = png.datauri
        await image.decode()
        const ctx = new OffscreenCanvas(80, 40).getContext('2d')
        ctx.drawImage(image, 0, 0)
        const pdf = await canvas.exportPDF('', 'arraybuffer')
        return {
          pixel: Array.from(ctx.getImageData(40, 20, 1, 1).data),
          bytes: Array.from(new Uint8Array(pdf.output)),
          link: canvas.getHref(canvas.getSvgContent().querySelector('image'))
        }
      }, action)
      const rgb = action === 'undo' ? [255, 0, 0] : [0, 0, 255]
      expect(result.link).toBe('tile.svg')
      expect.soft(result.pixel).toEqual([...rgb, 255])
      const pdf = Buffer.from(result.bytes)
      const offset = pdfImageStart(pdf) + (20 * 80 + 40) * 3
      expect.soft([...pdf.subarray(offset, offset + 3)]).toEqual(rgb)
    }
  })

  for (const availability of ['online', 'offline']) {
    test(`PNG and PDF keep the views selected by linked SVG images ${availability}`, async ({ page }) => {
      // The default view is red. The drawing uses two other tiles from this sheet.
      const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
        <view id="blue" viewBox="40 0 40 40"/>
        <rect width="40" height="40" fill="red"/>
        <rect x="40" width="40" height="40" fill="blue"/>
        <rect x="80" width="40" height="40" fill="lime"/>
      </svg>`
      let available = true
      await page.route('**/tiles.svg*', route => {
        if (available) return route.fulfill({ contentType: 'image/svg+xml', body: sheet })
        if (route.request().url().includes('?v=1')) return route.abort('internetdisconnected')
        return route.fulfill({ status: 404 })
      })
      await page.evaluate(() => {
        const canvas = window.svgEditor.svgCanvas
        canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="80" height="40">
          <image width="40" height="40" href="tiles.svg?v=1#blue"/>
          <image x="40" width="40" height="40" xlink:href="tiles.svg#svgView(viewBox(80,0,40,40))"/>
        </svg>`)
      })
      if (availability === 'offline') {
        await page.waitForFunction(() => {
          const canvas = window.svgEditor.svgCanvas
          return Array.from(canvas.getSvgContent().querySelectorAll('image')).every(img => canvas.getEncodableImages(canvas.getHref(img)))
        })
        available = false
      }
      const result = await page.evaluate(async () => {
        const canvas = window.svgEditor.svgCanvas
        const links = () => Array.from(canvas.getSvgContent().querySelectorAll('image'), image => canvas.getHref(image))
        const before = links()
        const png = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
        URL.revokeObjectURL(png.bloburl)
        const image = new Image()
        image.src = png.datauri
        await image.decode()
        const ctx = new OffscreenCanvas(80, 40).getContext('2d')
        ctx.drawImage(image, 0, 0)
        const colors = [20, 60].map(x => Array.from(ctx.getImageData(x, 20, 1, 1).data))
        const pdf = await canvas.exportPDF('', 'arraybuffer')
        return { before, after: links(), colors, bytes: Array.from(new Uint8Array(pdf.output)) }
      })
      expect(result.after).toEqual(result.before)
      expect.soft(result.colors).toEqual([[0, 0, 255, 255], [0, 255, 0, 255]])

      // Sample the center of each tile in the PDF's uncompressed RGB image.
      const pdf = Buffer.from(result.bytes)
      const start = pdfImageStart(pdf)
      const colors = [20, 60].map(x => {
        const offset = start + (20 * 80 + x) * 3
        return [...pdf.subarray(offset, offset + 3)]
      })
      expect(colors).toEqual([[0, 0, 255], [0, 255, 0]])
    })
  }

  test('raster export puts formats without transparency on a white background', async ({ page, browserName }) => {
    const pixels = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60">
        <rect x="20" y="10" width="20" height="40"/>
        <rect x="40" y="10" width="20" height="40" opacity="0.5"/>
      </svg>`)
      const result = {}
      for (const type of ['PNG', 'WEBP', 'JPEG', 'BMP', 'ICO']) {
        const { datauri, bloburl } = await canvas.rasterExport(type, 1, '', { avoidEvent: true })
        URL.revokeObjectURL(bloburl)
        const image = new Image()
        image.src = datauri
        await image.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(image, 0, 0)
        // Outside the shapes, on the opaque one and on the half transparent one
        result[type] = [5, 30, 50].map(x => Array.from(ctx.getImageData(x, 30, 1, 1).data))
      }
      return result
    })
    const clear = [0, 0, 0, 0]
    const white = [255, 255, 255, 255]
    const black = [0, 0, 0, 255]
    // Compression and rounding may shift a channel by up to 4
    const near = pixel => pixel.map(value => expect.closeTo(value, -1))
    for (const type of ['PNG', 'WEBP']) {
      expect(pixels[type].slice(0, 2)).toEqual([clear, black])
      expect(pixels[type][2]).toEqual(near([0, 0, 0, 128]))
    }
    for (const type of ['JPEG', 'BMP']) {
      expect(pixels[type].slice(0, 2)).toEqual([white, black])
      expect(pixels[type][2]).toEqual(near([128, 128, 128, 255]))
    }
    // An icon isn't put on white. Chromium returns a PNG for it and Firefox a BMP.
    expect(pixels.ICO).toEqual(browserName === 'firefox'
      ? [black, black, near(black)]
      : [clear, black, near([0, 0, 0, 128])])
  })

  test('export button visible in menu', async ({ page }) => {
    await openMainMenu(page)
    await expect(page.locator('#tool_export')).toBeVisible()
  })

  test('exporting while editing a group keeps the opacity of the other shapes', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const canvas = window.svgEditor.svgCanvas
      canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60">
        <g>
          <g id="group"><rect id="inside" width="20" height="60" fill="blue"/></g>
          <rect id="beside" x="60" width="20" height="60" fill="blue"/>
        </g>
        <rect id="solid" x="20" width="20" height="60" fill="blue"/>
        <rect id="faded" x="40" width="20" height="60" fill="blue" opacity="0.5"/>
      </svg>`)
      const root = canvas.getSvgContent()
      const opacities = svg => ['inside', 'solid', 'faded', 'beside'].map(id => svg.querySelector(`#${id}`).getAttribute('opacity'))
      canvas.setContext(root.querySelector('#group'))
      const dimmed = opacities(root)

      const { datauri, bloburl } = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
      URL.revokeObjectURL(bloburl)
      const image = new Image()
      image.src = datauri
      await image.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = [10, 30, 50, 70].map(x => Array.from(ctx.getImageData(x, 30, 1, 1).data))

      // The PDF holds a picture of the drawing, so check the SVG it is made from
      const createObjectURL = URL.createObjectURL
      const blobs = []
      URL.createObjectURL = blob => {
        blobs.push(blob)
        return createObjectURL.call(URL, blob)
      }
      try {
        await canvas.exportPDF('', 'arraybuffer')
      } finally {
        URL.createObjectURL = createObjectURL
      }
      const source = await blobs.find(blob => blob.type.startsWith('image/svg+xml')).text()
      const pdf = opacities(new DOMParser().parseFromString(source, 'image/svg+xml'))

      const stillEditing = canvas.getCurrentGroup() === root.querySelector('#group')
      return { dimmed, pixels, pdf, stillEditing, after: opacities(root) }
    })
    // The editor dims the other shapes, before and after the export
    expect(result.dimmed).toEqual([null, '0.33', '0.165', '0.33'])
    expect(result.after).toEqual(result.dimmed)
    expect(result.stillEditing).toBe(true)
    const blue = [0, 0, 255, 255]
    // Rounding may shift a channel of the half transparent shape a little
    const halfBlue = [0, 0, 255, 128].map(value => expect.closeTo(value, -1))
    expect(result.pixels).toEqual([blue, blue, halfBlue, blue])
    expect(result.pdf).toEqual([null, null, '0.5', null])
  })

  test('saving keeps a gradient used outside its marker', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">
      <defs>
        <marker id="arrow" color-interpolation="linearRGB">
          <linearGradient id="paint"><stop stop-color="red"/><stop offset="1" stop-color="lime"/></linearGradient>
        </marker>
        <marker id="unused"><radialGradient id="spare"/></marker>
      </defs>
      <rect width="100" height="100" fill="url(#paint)"/>
    </svg>`)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(saved).not.toContain('id="unused"')
    expect(saved).toContain('id="paint"')
    await setSvgSource(page, saved)
    await expect(page.locator('#svgcontent #paint')).toHaveAttribute('color-interpolation', 'linearRGB')
  })

  test('saving keeps nested SVG artwork in a referenced symbol', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
      <defs>
        <symbol id="tile">
          <svg width="72" height="44"><rect width="72" height="44" fill="red"/></svg>
        </symbol>
        <svg id="unused"><rect width="12" height="12"/></svg>
      </defs>
      <use id="copy" x="28" y="38" href="#tile"/>
    </svg>`)

    const bounds = () => page.locator('#svgcontent #copy').evaluate(use => {
      const { x, y, width, height } = use.getBBox()
      return [x, y, width, height]
    })
    await expect(page.locator('#svgcontent defs > svg#unused')).toHaveCount(1)
    expect(await bounds()).toEqual([28, 38, 72, 44])
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(await bounds()).toEqual([28, 38, 72, 44])
    expect(saved).not.toContain('id="unused"')
    await setSvgSource(page, saved)
    expect(await bounds()).toEqual([28, 38, 72, 44])
  })

  test('saving removes unused grouped SVGs but keeps artwork in a referenced group', async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
      <defs>
        <mask id="cutout"><svg width="72" height="44"><rect width="72" height="44" fill="white"/></svg></mask>
        <g id="tile"><g><svg width="72" height="44"><rect width="72" height="44"/></svg></g></g>
        <g><svg id="unused" width="12" height="12"><rect width="12" height="12"/></svg></g>
      </defs>
      <use id="copy" href="#tile" mask="url(#cutout)"/>
    </svg>`)

    const width = () => page.locator('#svgcontent #copy').evaluate(use => use.getBBox().width)
    await expect(page.locator('#svgcontent defs g > svg#unused')).toHaveCount(1)
    expect(await width()).toBe(72)
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    expect(saved).not.toContain('id="unused"')
    expect(await width()).toBe(72)
    await setSvgSource(page, saved)
    await expect(page.locator('#svgcontent #cutout svg rect')).toHaveCount(1)
    expect(await width()).toBe(72)
  })

  test.describe('Export quality', () => {
    test.use({ hasTouch: true })

    for (const [format, input, expected, touch] of [
      ['JPEG', '110', 0.65, false],
      ['WEBP', '25%', 0.25, false],
      ['JPEG', '0%', 0, true]
    ]) {
      test(`${format} export uses the last valid quality percentage after entering ${input}`, async ({ page }) => {
        await page.evaluate(() => {
          window.exportResult = new Promise(resolve => {
            window.svgEditor.svgCanvas.bind('exported', (win, { type, quality, bloburl }) => {
              URL.revokeObjectURL(bloburl)
              resolve({ type, quality })
            })
          })
        })
        await openMainMenu(page)
        await page.locator('#tool_export').click()
        await page.locator('#export_box select').selectOption(format)
        const quality = page.locator('#se-quality input')
        await quality.fill('65')
        await quality.press('Tab')
        await quality.fill(input)
        const ok = page.locator('#export_ok')
        if (touch) await ok.tap()
        else await ok.click()
        expect(await page.evaluate(() => window.exportResult)).toEqual({ type: format, quality: expected })
        await expect(quality).toHaveValue(String(expected * 100))
      })
    }
  })

  test('export dialog opens', async ({ page }) => {
    await openMainMenu(page)
    await page.locator('#tool_export').click()
    // Scope to the export dialog to avoid the storage dialog select (#se-storage-pref) that may also be present.
    await expect(page.locator('#export_box select')).toBeVisible()
  })
})

test.describe('PDF export outside Chrome', () => {
  test.use({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0' })

  test('downloads the PDF instead of reporting a blocked popup', async ({ page }) => {
    await visitAndApproveStorage(page)
    await openMainMenu(page)
    await page.locator('#tool_export').click()
    await page.locator('#export_box select').selectOption('PDF')
    const download = page.waitForEvent('download')
    await page.locator('#export_ok').click()
    const file = await download
    expect(file.suggestedFilename()).toBe('svg.pdf')
    const pdf = await readFile(await file.path(), 'latin1')
    expect(pdf.startsWith('%PDF-')).toBe(true)
    await expect(page.getByText('Popup window may be blocked by browser')).toHaveCount(0)
  })
})

test('PNG and PDF export support embedded HTML alongside SVG shapes', async ({ page }) => {
  await visitAndApproveStorage(page)
  const { colors, bytes, pngIssues, pdfIssues } = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
      <rect width="80" height="40" fill="red"/>
      <style>foreignObject div { background: #0000ff; width: 40px; height: 40px }</style>
      <foreignObject width="40" height="40">
        <div xmlns="http://www.w3.org/1999/xhtml">é</div>
      </foreignObject>
    </svg>`)
    const result = await canvas.rasterExport('PNG', 1, '', { avoidEvent: true })
    URL.revokeObjectURL(result.bloburl)
    const png = new Image()
    png.src = result.datauri
    await png.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(png, 0, 0)
    const colors = [30, 60].map(x => Array.from(ctx.getImageData(x, 30, 1, 1).data))
    const pdf = await canvas.exportPDF('', 'arraybuffer')
    return { colors, bytes: Array.from(new Uint8Array(pdf.output)), pngIssues: result.issueCodes, pdfIssues: pdf.issueCodes }
  })
  expect(colors).toEqual([[0, 0, 255, 255], [255, 0, 0, 255]])

  expect(pngIssues).toEqual([])
  expect(pdfIssues).toEqual([])

  const pdf = Buffer.from(bytes)
  const start = pdfImageStart(pdf)
  for (const [index, x] of [30, 60].entries()) {
    const offset = start + (30 * 80 + x) * 3
    expect([...pdf.subarray(offset, offset + 3)]).toEqual(colors[index].slice(0, 3))
  }
})

test('BMP export returns bitmap bytes for both URLs, even with padded rows', async ({ page }) => {
  await visitAndApproveStorage(page)
  const result = await page.evaluate(async () => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setSvgString(`<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2">
      <rect width="1" height="1" fill="red"/>
      <rect x="2" y="1" width="1" height="1" fill="blue"/>
    </svg>`)
    const { datauri, bloburl, mimeType } = await canvas.rasterExport('BMP', 1, '', { avoidEvent: true })
    try {
      return await Promise.all([datauri, bloburl].map(async url => {
        const blob = await (await fetch(url)).blob()
        const header = await blob.slice(0, 2).text()
        const image = new Image()
        image.src = url
        await image.decode()
        const ctx = new OffscreenCanvas(3, 2).getContext('2d')
        ctx.drawImage(image, 0, 0)
        const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
        return [mimeType, blob.type, header, image.width, image.height, pixel(0, 0), pixel(1, 0), pixel(2, 1)]
      }))
    } finally {
      URL.revokeObjectURL(bloburl)
    }
  })
  const bitmap = ['image/bmp', 'image/bmp', 'BM', 3, 2, [255, 0, 0, 255], [255, 255, 255, 255], [0, 0, 255, 255]]
  expect(result).toEqual([bitmap, bitmap])
})
