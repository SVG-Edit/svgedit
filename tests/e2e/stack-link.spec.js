import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
  <g class="layer"><title>Art</title>
    <rect id="back" x="120" width="60" height="60"/>
    <a id="link" href="detail.svg" transform="translate(120 0)">
      <title>Details</title>
      <rect id="box" width="60" height="60" fill="green"/>
    </a>
    <rect id="front" x="120" width="60" height="60"/>
    <rect id="other" x="300" width="60" height="60"/>
  </g>
</svg>`

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing)
})

test('stacking a linked shape moves its link past overlapping siblings', async ({ page }) => {
  const orders = await page.locator('#box').evaluate(box => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([box], true)
    const order = () => [...canvas.getCurrentDrawing().getCurrentLayer().children]
      .filter(el => el.localName !== 'title').map(el => el.id)
    canvas.moveUpDownSelected('Up')
    const raised = order()
    canvas.moveToBottomSelectedElement()
    const bottom = order()
    canvas.moveToTopSelectedElement()
    const top = order()
    canvas.moveUpDownSelected('Down')
    const lowered = order()
    canvas.undoMgr.undo()
    const undone = order()
    canvas.undoMgr.redo()
    return [raised, bottom, top, lowered, undone, order()]
  })
  const top = ['back', 'front', 'other', 'link']
  const original = ['back', 'link', 'front', 'other']
  expect(orders).toEqual([
    ['back', 'front', 'link', 'other'],
    ['link', 'back', 'front', 'other'],
    top, original, top, original
  ])
  await expect(page.locator('#link[href="detail.svg"] > #box')).toHaveCount(1)
})

test('stacking inside a link leaves the link itself in place', async ({ page }) => {
  await page.locator('#box').evaluate(box => {
    const canvas = window.svgEditor.svgCanvas
    const second = box.cloneNode()
    second.id = 'second'
    box.after(second)
    canvas.setContext('link')
    canvas.selectOnly([box], true)
    canvas.moveToTopSelectedElement()
  })
  await expect(page.locator('#link > #second + #box')).toHaveCount(1)
  await expect(page.locator('#back + #link + #front')).toHaveCount(1)
})

for (const tag of ['g', 'style']) {
  test(`a link containing <${tag}> moves with its shape`, async ({ page }) => {
    await page.locator('#box').evaluate((box, tag) => {
      const node = document.createElementNS(box.namespaceURI, tag)
      box.before(node)
      if (tag === 'g') node.append(box)
      else node.textContent = '#box { fill: blue }'
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([box], true)
      canvas.moveToTopSelectedElement()
    }, tag)
    await expect(page.locator('#other + #link #box')).toHaveCount(1)
  })
}
