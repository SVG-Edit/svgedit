import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, transform] of [
  ['scaled', 'translate(100px, 80px) scale(2, 3)'],
  ['reflected', 'translate(400px, 80px) scale(-2, 1)'],
  ['rotated', 'translate(400px, 100px) rotate(90deg)']
]) {
  test(`align to the page inside a ${name} layer`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="-50 -20 640 480">
      <g class="layer" style="transform: ${transform}"><title>Art</title>
        <rect id="box" x="20" y="10" width="40" height="30"/>
      </g>
    </svg>`)
    const result = await page.locator('#box').evaluate(box => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([box], true)
      const bounds = () => {
        const rect = box.getBoundingClientRect()
        const paper = document.querySelector('#canvasBackground > rect')
        const { x, y, height } = paper.getBBox()
        const corner = new DOMPoint(x, y + height).matrixTransform(paper.getScreenCTM())
        return [rect.left - corner.x, rect.bottom - corner.y]
      }
      const before = bounds()
      canvas.alignSelectedElements('l', 'page')
      const left = bounds()
      canvas.alignSelectedElements('b', 'page')
      const bottom = bounds()
      canvas.undoMgr.undo()
      canvas.undoMgr.undo()
      return { before, left, bottom, undone: bounds() }
    })
    expect(result.left[0]).toBeCloseTo(0, 1)
    expect(result.left[1]).toBeCloseTo(result.before[1], 1)
    expect(result.bottom[0]).toBeCloseTo(0, 1)
    expect(result.bottom[1]).toBeCloseTo(0, 1)
    expect(result.undone).toEqual(result.before)
  })
}

test('page alignment includes a fixed stroke inside a group at 200%', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
    <g class="layer" transform="translate(100 80)"><title>Art</title>
      <g id="group" transform="scale(2)">
        <rect id="box" x="20" y="10" width="40" height="30" stroke="red"
          stroke-width="10" vector-effect="non-scaling-stroke"/>
      </g>
    </g>
  </svg>`)
  const gap = await page.locator('#box').evaluate(box => {
    const canvas = window.svgEditor.svgCanvas
    window.svgEditor.zoomImage(2)
    canvas.setContext('group')
    canvas.selectOnly([box], true)
    canvas.alignSelectedElements('r', 'page')
    const paper = document.querySelector('#canvasBackground > rect')
    const { x, width } = paper.getBBox()
    const right = new DOMPoint(x + width, 0).matrixTransform(paper.getScreenCTM())
    const rect = box.getBBox()
    return right.x - new DOMPoint(rect.x + rect.width, 0).matrixTransform(box.getScreenCTM()).x
  })
  expect(gap).toBeCloseTo(5, 1)
})
