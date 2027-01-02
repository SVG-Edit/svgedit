import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const defs = `
  <style>.clipped{clip-path:url(#clip)} .free{clip-path:none;mask:none}</style>
  <clipPath id="clip"><circle cx="150" cy="110" r="40"/></clipPath>
  <clipPath id="small"><rect x="100" y="80" width="60" height="25"/></clipPath>
  <mask id="mask"><rect x="100" y="70" width="80" height="60" fill="white"/></mask>
  <mask id="area" maskUnits="userSpaceOnUse" x="110" y="80" width="60" height="40"><rect width="400" height="300" fill="white"/></mask>`

const children = {
  plain: '<rect x="100" y="80" width="60" height="50" fill="red"/><path d="M150 80h50v60z" fill="blue"/>',
  transformed: '<rect x="100" y="80" width="60" height="50" fill="red" transform="rotate(20 130 105)"/><path d="M75 40h25v30z" fill="blue" transform="scale(2)"/>',
  clipped: '<rect x="100" y="80" width="60" height="50" fill="red" clip-path="url(#small)"/><rect x="160" y="100" width="40" height="30" fill="blue"/>',
  overridden: '<rect class="free" x="100" y="80" width="60" height="50" fill="red"/>',
  thin: '<line x1="80" y1="100" x2="220" y2="100" stroke="green" stroke-width="30"/>'
}

test.describe('ungroup a group with a clip path or mask', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const style of ['clip-path:url(other.svg#clip)', 'clip-path:circle(30px)', 'mask-image:url(#mask),url(#area)']) {
    test(`a group with ${style} can still be ungrouped`, async ({ page }) => {
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><defs>${defs}<style>#group{${style}}</style></defs>
        <g class="layer"><title>Layer 1</title><g id="group">${children.plain}</g></g></svg>`)
      await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.selectOnly([document.getElementById('group')], true)
        svgCanvas.ungroupSelectedElement()
      })
      await expect(page.locator('#group')).toHaveCount(0)
      await expect(page.locator('#svgcontent g.layer > path')).toHaveCount(1)
    })
  }

  // Browsers round the pixels on the edge of a rotated clip differently, so a few of them can differ
  const edgePixels = 40

  // The number of pixels that differ between two drawings
  const differences = (page, before, after) => page.evaluate(async drawings => {
    const [a, b] = await Promise.all(drawings.map(async drawing => {
      const image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(drawing)}`
      await image.decode()
      const context = new OffscreenCanvas(400, 300).getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, 400, 300).data
    }))
    let count = 0
    for (let i = 3; i < a.length; i += 4) {
      if ([0, 1, 2, 3].some(channel => Math.abs(a[i - channel] - b[i - channel]) > 100)) count++
    }
    return count
  }, [before, after])

  // Undo can put the attributes back in another order
  const sortAttributes = source => source.replace(/<g id="group"[^>]*>/, tag => tag.match(/[\w-]+="[^"]*"/g).sort().join(' '))

  const getSource = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())

  for (const [name, id] of [['clip-path', 'clip'], ['mask', 'area']]) {
    test(`ungroup keeps a quoted ${name} URL containing parentheses`, async ({ page }) => {
      const resources = defs.replace(`id="${id}"`, `id="${id}(1)"`)
      await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
        <defs>${resources}</defs>
        <g class="layer"><title>Art</title><g id="group" ${name}='url("#${id}(1)")'>${children.plain}</g></g>
      </svg>`)
      const before = await getSource(page)
      await page.evaluate(() => {
        const canvas = window.svgEditor.svgCanvas
        canvas.selectOnly([document.getElementById('group')], true)
        canvas.ungroupSelectedElement()
      })
      await expect(page.locator('#group')).toHaveCount(0)
      expect(await differences(page, before, await getSource(page))).toBeLessThan(edgePixels)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#group')).toHaveCount(1)
      await page.locator('#tool_redo').click()
      expect(await differences(page, before, await getSource(page))).toBeLessThan(edgePixels)
    })
  }

  for (const clip of ['clip-path="url(#clip)"', 'class="clipped"', 'style="clip-path:url(#clip)"', 'mask="url(#mask)"', 'mask="url(#area)"', 'mask="url(#mask)" clip-path="url(#clip)"']) {
    for (const transform of ['', ' transform="translate(30 20) rotate(15)"']) {
      test(`${clip}${transform} looks the same`, async ({ page }) => {
        for (const [name, content] of Object.entries(children)) {
          await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><defs>${defs}</defs>
            <g class="layer"><title>Layer 1</title><g id="group" ${clip}${transform}>${content}</g></g></svg>`)
          const before = await getSource(page)
          const ungroup = () => page.evaluate(() => {
            const { svgCanvas } = window.svgEditor
            svgCanvas.selectOnly([document.getElementById('group')], true)
            svgCanvas.ungroupSelectedElement()
          })
          await ungroup()
          await expect(page.locator('#group')).toHaveCount(0)
          const after = await getSource(page)
          expect(await differences(page, before, after), name).toBeLessThan(edgePixels)

          await page.locator('#tool_undo').click()
          await expect(page.locator('#group')).toHaveCount(1)
          expect(sortAttributes(await getSource(page))).toBe(sortAttributes(before))
          await page.locator('#tool_redo').click()
          await expect(page.locator('#group')).toHaveCount(0)
          expect(await differences(page, before, await getSource(page)), `${name} after redo`).toBeLessThan(edgePixels)
        }
      })
    }
  }
})
