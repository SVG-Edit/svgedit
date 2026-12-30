import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [width, height] of [[0.5, 40], [60.75, 30.75], [20, 0.25]]) {
  for (const format of ['PNG', 'PDF']) {
    test(`${format} exports the whole ${width} by ${height} page`, async ({ page }) => {
      await visitAndApproveStorage(page)
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="-4 9 ${width} ${height}">
        <rect x="-4" y="9" width="${width}" height="${height}" fill="blue"/>
      </svg>`)
      const expected = [Math.ceil(width), Math.ceil(height)]
      const before = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
      if (format === 'PNG') {
        const result = await page.evaluate(async () => {
          const image = new Image()
          const png = await window.svgEditor.svgCanvas.rasterExport('PNG', 1, '', { avoidEvent: true })
          URL.revokeObjectURL(png.bloburl)
          image.src = png.datauri
          await image.decode()
          const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
          ctx.drawImage(image, 0, 0)
          const pixel = ctx.getImageData(image.width - 1, image.height - 1, 1, 1).data
          return { size: [image.width, image.height], pixel: Array.from(pixel) }
        })
        expect(result.size).toEqual(expected)
        expect(result.pixel[2]).toBe(255)
        expect(result.pixel[3]).toBeGreaterThan(0)
      } else {
        const output = await page.evaluate(async () => {
          const pdf = await window.svgEditor.svgCanvas.exportPDF('', 'arraybuffer')
          return new TextDecoder().decode(pdf.output)
        })
        expect(output).toContain('/I0 Do')
        expect(output).toContain('/Width ' + expected[0] + '\n/Height ' + expected[1])
        const pageSize = output.match(/\/MediaBox \[0\.? 0\.? ([\d.]+) ([\d.]+)\]/)
        expect(pageSize.slice(1).map(Number)).toEqual([width, height])
      }
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toBe(before)
    })
  }
}
