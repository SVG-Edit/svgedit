import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const dot = '<circle id="dot" cx="10" cy="10" r="6" fill="red"/>'
const layer = content => `<g class="layer"><title>Layer 1</title>${content}</g>`

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<number[][]>} The center of each instance on the screen. The
 * box around a rotated circle depends on how the rotation is written.
 */
const getCenters = page => page.evaluate(() => {
  return [...document.querySelectorAll('#svgcontent .layer use')].map(use => {
    const { x, y, width, height } = use.getBoundingClientRect()
    return [x + width / 2, y + height / 2]
  })
})

const expectCenters = async (page, expected) => {
  const centers = await getCenters(page)
  expect(centers).toHaveLength(expected.length)
  centers.flat().forEach((value, i) => expect(value).toBeCloseTo(expected.flat()[i], 0))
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
    ['a transform of their own', `<g id="target" transform="translate(40 30) scale(2)">${dot}<use href="#dot" x="20" transform="rotate(30)"/></g>`],
    ['a place in another group', `<g id="target" transform="translate(40 30) scale(3)">${dot}<g><use href="#dot" x="18" y="4"/></g></g>`],
    ['a place outside the group', `<g id="target" transform="translate(40 30) scale(3)">${dot}</g><use href="#dot" x="80" y="60"/>`],
    ['an instance of an instance', `<g id="target" transform="translate(40 30) scale(3)">${dot}<use id="first" href="#dot" x="18" y="4"/><use href="#first" y="15"/></g>`]
  ]) {
    test(`stay in place when ungrouping, with ${name}`, async ({ page }) => {
      await load(page, layer(content))
      const before = await getCenters(page)
      await ungroup(page)
      await expect(page.locator('#target')).toHaveCount(0)
      await expectCenters(page, before)

      await page.locator('#tool_undo').click()
      await expect(page.locator('#target')).toHaveCount(1)
      await expectCenters(page, before)

      await page.locator('#tool_redo').click()
      await expect(page.locator('#target')).toHaveCount(0)
      await expectCenters(page, before)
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
