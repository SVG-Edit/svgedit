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

  test('automatic dimensions follow the picture unless the drawing supplies a style', async ({ page }) => {
    await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <style>.poster { width: 120px; height: 80px }</style>
      <image id="item" width="auto" height="auto" href="${picture}"/>
    </svg>`)
    await expect.poll(() => box(page)).toEqual([0, 0, 60, 40])
    await image(page).evaluate(el => el.setAttribute('class', 'poster'))
    await expect.poll(() => box(page)).toEqual([0, 0, 120, 80])
    await image(page).evaluate(el => el.removeAttribute('class'))
    await expect.poll(() => box(page)).toEqual([0, 0, 60, 40])
    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    await expect(image(page)).toHaveAttribute('width', 'auto')
    await expect(image(page)).toHaveAttribute('height', 'auto')
    await expect.poll(() => box(page)).toEqual([0, 0, 60, 40])
  })

  for (const [name, attributes, size] of [
    ['no size', '', [60, 40]],
    ['only a width', 'width="120"', [120, 80]],
    ['only a height', 'height="20"', [30, 20]],
    ['an automatic width', 'width="auto" height="40"', [60, 40]],
    ['an automatic height', 'width="60" height="auto"', [60, 40]]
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

  for (const [name, attributes, sizes] of [
    ['without a size', '', [null, null]],
    ['with automatic dimensions', 'width="auto" height="auto"', ['auto', 'auto']]
  ]) {
    test(`an image ${name} can be resized`, async ({ page }) => {
      await open(page, attributes)
      const handle = await page.locator('#selectorGrip_resize_se').boundingBox()
      const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 60, y + 40, { steps: 4 })
      await page.mouse.up()
      expect(await box(page)).toEqual([100, 80, 120, 80])
      await page.locator('#tool_undo').click()
      expect(await box(page)).toEqual([100, 80, 60, 40])
      expect(await image(page).evaluate(elem => ['width', 'height'].map(name => elem.getAttribute(name)))).toEqual(sizes)
    })
  }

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

  for (const [name, attributes, size, corner] of [
    ['no size', '', [null, null], [300, 160]],
    ['only a width', 'width="60"', ['60', null], [180, 100]],
    ['only a height', 'height="40"', [null, '40'], [220, 120]],
    ['automatic dimensions', 'width="auto" height="auto"', ['auto', 'auto'], [300, 160]],
    ['an automatic width', 'width="auto" height="40"', ['auto', '40'], [220, 120]],
    ['an automatic height', 'width="60" height="auto"', ['60', 'auto'], [180, 100]]
  ]) {
    test(`an image with ${name} keeps its automatic size when ungrouped and its picture changes`, async ({ page }) => {
      await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
        <g id="group" transform="scale(2)"><image id="item" x="30" y="20" ${attributes} href="${picture}"/></g></g></svg>`)
      await expect.poll(() => box(page)).toEqual([30, 20, 60, 40])
      await page.evaluate(() => {
        const canvas = window.svgEditor.svgCanvas
        canvas.selectOnly([document.getElementById('group')], true)
        canvas.ungroupSelectedElement()
      })
      await expect(page.locator('#group')).toHaveCount(0)
      const sizes = () => image(page).evaluate(elem => ['width', 'height'].map(name => elem.getAttribute(name)))
      expect(await sizes()).toEqual(size)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#group #item')).toHaveCount(1)
      await page.locator('#tool_redo').click()
      await expect(page.locator('#group')).toHaveCount(0)
      expect(await sizes()).toEqual(size)
      const replacement = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"/>')}`
      await image(page).evaluate((elem, href) => { elem.setAttribute('href', href) }, replacement)
      await expect.poll(() => image(page).evaluate(elem => {
        const { x, y, width, height } = elem.getBBox()
        const matrix = elem.closest('.layer').getScreenCTM().inverse().multiply(elem.getScreenCTM())
        return [[x, y], [x + width, y + height]].map(([x, y]) => {
          const point = new DOMPoint(x, y).matrixTransform(matrix)
          return [Math.round(point.x), Math.round(point.y)]
        })
      })).toEqual([[60, 40], corner])
    })
  }
})
