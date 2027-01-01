import { test, expect } from './fixtures.js'
import { visitAndApproveStorage, setSvgSource } from './helpers.js'

// Browsers draw an ellipse with one radius as a circle
const open = async (page, radius, wrap = content => content) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><g><title>Layer 1</title>${wrap(`<ellipse cx="200" cy="150" ${radius} fill="red"/>`)}</g></svg>`)
}

const edit = (page, action) => page.evaluate(name => {
  const { svgCanvas } = window.svgEditor
  const shape = document.querySelector('#svgcontent ellipse')
  svgCanvas.selectOnly([shape], true)
  const actions = {
    move: () => svgCanvas.moveSelectedElements(30, 20, true),
    flip: () => svgCanvas.flipSelectedElements(-1, 1),
    stretch: () => {
      shape.setAttribute('transform', 'translate(200 150) scale(2 1) translate(-200 -150)')
      svgCanvas.recalculateDimensions(shape)
    },
    ungroup: () => {
      svgCanvas.selectOnly([shape.parentNode], true)
      svgCanvas.moveSelectedElements(30, 20, true)
      svgCanvas.ungroupSelectedElement()
    }
  }
  actions[name]()
}, action)

const read = page => page.locator('#svgcontent ellipse').evaluate(elem =>
  Object.fromEntries(['cx', 'cy', 'rx', 'ry', 'transform'].map(name => [name, elem.getAttribute(name)])))

const ellipse = (cx, cy, rx, ry) => ({ cx, cy, rx, ry, transform: null })

for (const [radius, action, expected] of [
  ['rx="60"', 'move', ellipse('230', '170', '60', '60')],
  ['ry="60"', 'move', ellipse('230', '170', '60', '60')],
  ['rx="10%"', 'move', ellipse('230', '170', '64', '64')],
  ['ry="10%"', 'move', ellipse('230', '170', '48', '48')],
  ['rx="60" ry="0"', 'move', ellipse('230', '170', '60', '0')],
  ['rx="60"', 'flip', ellipse('200', '150', '60', '60')],
  ['rx="60"', 'stretch', ellipse('200', '150', '120', '60')],
  ['ry="60"', 'stretch', ellipse('200', '150', '120', '60')]
]) {
  test(`${action} an ellipse with ${radius}`, async ({ page }) => {
    await open(page, radius)
    await edit(page, action)
    expect(await read(page)).toEqual(expected)
  })
}

for (const viewBox of ['', 'viewBox="0 0 100 50"']) {
  test(`move an ellipse with one radius in a nested svg ${viewBox}`, async ({ page }) => {
    await open(page, 'rx="10%"', content => `<svg width="200" height="150" ${viewBox}>${content}</svg>`)
    await edit(page, 'move')
    const { rx, ry } = await read(page)
    const radius = viewBox ? '10' : '20'
    expect({ rx, ry }).toEqual({ rx: radius, ry: radius })
  })
}

test('ungroup an ellipse with one radius', async ({ page }) => {
  await open(page, 'rx="60"', content => `<g>${content}<rect width="10" height="10"/></g>`)
  await edit(page, 'ungroup')
  expect(await read(page)).toEqual(ellipse('230', '170', '60', '60'))
})

test('undo moving an ellipse with one radius', async ({ page }) => {
  await open(page, 'rx="60"')
  await edit(page, 'move')
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.undo())
  expect(await read(page)).toEqual(ellipse('200', '150', '60', null))
  await page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.redo())
  expect(await read(page)).toEqual(ellipse('230', '170', '60', '60'))
})
