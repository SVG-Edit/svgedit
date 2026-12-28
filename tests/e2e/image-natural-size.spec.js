import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const picture = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="gold"/></svg>')}`

test.describe('Images that take their size from the picture', () => {
  const image = page => page.locator('#item')
  const open = async (page, attributes = '', size = [60, 40]) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
      <image id="item" x="100" y="80" ${attributes} href="${picture}"/></g></svg>`)
    await expect.poll(async () => (await box(page)).slice(2)).toEqual(size)
    await page.evaluate(() => window.svgEditor.svgCanvas.selectOnly([document.getElementById('item')], true))
  }
  const box = page => image(page).evaluate(elem => {
    const { x, y, width, height } = elem.getBBox()
    return [x, y, width, height].map(Math.round)
  })

  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  for (const [name, attributes, size] of [
    ['no size', '', [60, 40]],
    ['only a width', 'width="120"', [120, 80]],
    ['only a height', 'height="20"', [30, 20]]
  ]) {
    test(`an image with ${name} keeps its size when it is dragged`, async ({ page }) => {
      await open(page, attributes, size)
      const before = await image(page).evaluate(elem => ['width', 'height'].map(name => elem.getAttribute(name)))
      const { x, y } = await image(page).boundingBox()
      await page.mouse.move(x + 10, y + 10)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 30, { steps: 4 })
      await page.mouse.up()
      expect(await box(page)).toEqual([130, 100, ...size])
      expect(await image(page).evaluate(elem => ['width', 'height'].map(name => elem.getAttribute(name)))).toEqual(before)
      await page.locator('#tool_undo').click()
      expect(await box(page)).toEqual([100, 80, ...size])
    })
  }

  test('an image without a size can be resized', async ({ page }) => {
    await open(page)
    const handle = await page.locator('#selectorGrip_resize_se').boundingBox()
    const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y + 40, { steps: 4 })
    await page.mouse.up()
    expect(await box(page)).toEqual([100, 80, 120, 80])
    await page.locator('#tool_undo').click()
    expect(await box(page)).toEqual([100, 80, 60, 40])
    await expect(image(page)).not.toHaveAttribute('width')
  })

  for (const [state, respond, event] of [
    ['failed to load', route => route.abort(), 'requestfailed'],
    // Chrome gives the image a default size until there is a response
    ['is still loading', () => {}, 'request']
  ]) {
    test(`an image that ${state} keeps the scale of its group`, async ({ page }) => {
      await page.route('https://pictures.example/late.svg', respond)
      const requested = page.waitForEvent(event, request => request.url().endsWith('/late.svg'))
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
        <g id="group" transform="scale(2)"><image id="item" x="30" y="20" href="https://pictures.example/late.svg"/></g></g></svg>`)
      await requested
      await page.evaluate(href => {
        const canvas = window.svgEditor.svgCanvas
        canvas.selectOnly([document.getElementById('group')], true)
        canvas.ungroupSelectedElement()
        document.getElementById('item').setAttribute('href', href)
      }, picture)
      const corners = () => image(page).evaluate(elem => {
        const { x, y, width, height } = elem.getBBox()
        const matrix = elem.closest('.layer').getScreenCTM().inverse().multiply(elem.getScreenCTM())
        return [[x, y], [x + width, y + height]].map(([x, y]) => {
          const point = new DOMPoint(x, y).matrixTransform(matrix)
          return [Math.round(point.x), Math.round(point.y)]
        })
      })
      await expect.poll(corners).toEqual([[60, 40], [180, 120]])
    })
  }
})
