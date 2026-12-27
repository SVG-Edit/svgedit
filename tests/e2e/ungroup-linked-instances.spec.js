import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const dot = '<circle id="dot" cx="10" cy="10" r="6" fill="red"/>'
const layer = content => `<g class="layer"><title>Layer 1</title>${content}</g>`

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<number[][]>} The center and size of each instance on the screen
 */
const getBoxes = page => page.evaluate(() => {
  return [...document.querySelectorAll('#svgcontent .layer use')].map(use => {
    const { x, y, width, height } = use.getBoundingClientRect()
    return [x + width / 2, y + height / 2, width, height]
  })
})

const expectBoxes = async (page, expected) => {
  const boxes = await getBoxes(page)
  expect(boxes).toHaveLength(expected.length)
  boxes.flat().forEach((value, i) => expect(value).toBeCloseTo(expected.flat()[i], 0))
}

const ungroup = page => page.evaluate(() => {
  const { svgCanvas } = window.svgEditor
  svgCanvas.selectOnly([svgCanvas.getElement('target')], true)
  svgCanvas.ungroupSelectedElement()
})

const load = async (page, content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">${content}</svg>`)
}

test.describe('instances of a shape in a group', () => {
  for (const [name, content] of [
    ['a moved group', `<g id="target" transform="translate(40 30)">${dot}<use href="#dot" x="18" y="4"/></g>`],
    ['a scaled group', `<g id="target" transform="translate(40 30) scale(3)">${dot}<use href="#dot" x="18" y="4"/></g>`],
    ['a rotated group', `<g id="target" transform="translate(90 30) rotate(20) scale(3)">${dot}<use href="#dot" x="18" y="4"/></g>`],
    ['a place in percent', `<g id="target" transform="translate(40 30)">${dot}<use href="#dot" x="10%" y="4"/></g>`],
    ['a transform of their own', `<g id="target" transform="translate(40 30) scale(2)">${dot}<use href="#dot" x="20" transform="rotate(30)"/></g>`],
    ['a place in another group', `<g id="target" transform="translate(40 30) scale(3)">${dot}<g><use href="#dot" x="18" y="4"/></g></g>`],
    ['a place outside the group', `<g id="target" transform="translate(40 30) scale(3)">${dot}</g><use href="#dot" x="80" y="60"/>`],
    ['an escaped reference', `<g id="target" transform="translate(40 30) scale(3)">${dot}<use href="#dot" x="18" y="4"/><use href="#%64ot" x="18" y="4"/></g>`],
    ['an instance of an instance', `<g id="target" transform="translate(40 30) scale(3)">${dot}<use id="first" href="#dot" x="18" y="4"/><use href="#first" y="15"/></g>`]
  ]) {
    test(`stay in place when ungrouping, with ${name}`, async ({ page }) => {
      await load(page, layer(content))
      const before = await getBoxes(page)
      await ungroup(page)
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBoxes(page, before)

      await page.locator('#tool_undo').click()
      await expect(page.locator('#target')).toHaveCount(1)
      await expectBoxes(page, before)

      await page.locator('#tool_redo').click()
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBoxes(page, before)
    })
  }

  for (const [name, transform, style, scale = 2] of [
    ['a scaled group', '', ''],
    ['a collapsed group', '', '', 0],
    ['an already scaled SVG', ' transform="scale(0.8)"', ''],
    ['an SVG with a styled origin', '', '<style>#nestedIcon { transform-origin: 12px 15px !important }</style>']
  ]) {
    test(`copies of a nested SVG stay put when ungrouping ${name}`, async ({ page }) => {
      await load(page, layer(style + `<g id="target" transform="translate(40 30) scale(${scale})">` +
        `<svg id="nestedIcon" x="4" y="6" width="36" height="36" viewBox="0 0 36 36"${transform}>` +
        '<circle cx="18" cy="18" r="6"/></svg></g>' +
        '<use href="#nestedIcon" x="120" y="10" width="36" height="36"/>' +
        '<use href="#nestedIcon" x="220" y="10" width="72" height="72"/>'))
      const original = page.locator('#target > svg#nestedIcon')
      const origin = () => original.evaluate(elem => [
        elem.getAttribute('transform-origin'), elem.style.transformOrigin, elem.style.transformBox
      ])
      const beforeOrigin = await origin()
      const before = await getBoxes(page)
      expect(before).toHaveLength(2)
      expect(before[0][2]).toBeGreaterThan(0)
      expect(before[1][2]).toBeGreaterThan(before[0][2])
      await ungroup(page)
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBoxes(page, before)
      await expect(page.locator('#svgcontent svg#nestedIcon')).toHaveCount(1)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#target')).toHaveCount(1)
      await expect(original).toHaveCount(1)
      expect(await origin()).toEqual(beforeOrigin)
      await expectBoxes(page, before)
      await page.locator('#tool_redo').click()
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBoxes(page, before)

      const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
      await setSvgSource(page, saved)
      await expectBoxes(page, before)
    })
  }

  for (const transform of ['rotate(30) scale(2)', 'skewX(20) scale(2 1.5)']) {
    test(`the frame of a linked copy stays tight after ungrouping ${transform}`, async ({ page }) => {
      await load(page, layer(`<g id="target" transform="translate(60 30) ${transform}">` +
        '<svg id="badge" x="4" y="6" width="36" height="36" viewBox="0 0 36 36">' +
        '<circle cx="18" cy="18" r="6"/></svg></g>' +
        '<use id="copy" href="#badge" x="165" y="40" width="36" height="36"/>'))
      const bounds = () => page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        const copy = svgCanvas.getElement('copy')
        svgCanvas.selectOnly([copy], true)
        const frame = svgCanvas.selectorManager.requestSelector(copy).selectorRect.getBoundingClientRect()
        const box = svgCanvas.getStrokedBBox([copy])
        svgCanvas.clearSelection()
        return [frame, box].flatMap(({ x, y, width, height }) => [x, y, width, height])
      })
      const before = await bounds()
      expect(before[2]).toBeGreaterThan(0)
      const expectBounds = async () => {
        const current = await bounds()
        current.forEach((value, i) => expect(value).toBeCloseTo(before[i], 1))
      }
      await ungroup(page)
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBounds()
      await page.locator('#tool_undo').click()
      await expect(page.locator('#target')).toHaveCount(1)
      await expectBounds()
      await page.locator('#tool_redo').click()
      await expect(page.locator('#target')).toHaveCount(0)
      await expectBounds()
      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      await expectBounds()
    })
  }

  test('stay in place when unlinking a symbol', async ({ page }) => {
    // The symbol is shown three times as large, and the square is where its instance goes
    await load(page, `<defs><symbol id="icon" viewBox="0 0 40 40">${dot}<use href="#dot" x="18" y="4"/></symbol></defs>` +
      layer('<use id="target" href="#icon" x="30" y="20" width="120" height="120"/><rect id="square" x="96" y="44" width="36" height="36"/>'))
    const expectInstance = async () => {
      const [instance, square] = await page.evaluate(() => ['use', '#square'].map(selector => {
        const { x, y, width, height } = document.querySelector(`#svgcontent .layer ${selector}`).getBoundingClientRect()
        return [x, y, width, height]
      }))
      instance.forEach((value, i) => expect(value).toBeCloseTo(square[i], 0))
    }

    await ungroup(page)
    await expectInstance()
    await page.locator('#tool_undo').click()
    await expect(page.locator('#target')).toHaveCount(1)
    await page.locator('#tool_redo').click()
    await expect(page.locator('#target')).toHaveCount(0)
    await expectInstance()
  })
})
