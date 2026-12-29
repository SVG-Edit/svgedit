import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

for (const [name, transform] of [
  ['translated', 'translate(100 80)'],
  ['scaled', 'translate(100px, 80px) scale(2, 3)'],
  ['reflected', 'translate(400px, 80px) scale(-2, 1)'],
  ['rotated', 'translate(400px, 100px) rotate(90deg)']
]) {
  test(`align to the page inside a ${name} layer`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="-50 -20 640 480">
      <g class="layer" ${name === 'translated' ? `transform="${transform}"` : `style="transform: ${transform}"`}><title>Art</title>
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

for (const layer of ['transform="translate(100 80)"', 'style="transform: scale(2)"']) {
  test(`fixed stroke inside a group at 200% with ${layer}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer" ${layer}><title>Art</title>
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
}

for (const shape of ['<circle cx="60" cy="60" r="30"/>', '<path d="M30 60 A30 30 0 0 1 90 60 A30 30 0 0 1 30 60 Z"/>']) {
  test(`align the curved edge in a rotated layer for ${shape}`, async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
      <g class="layer" transform="translate(180 50) rotate(45)"><title>Art</title>${shape}</g>
    </svg>`)
    const distance = await page.locator('#svgcontent .layer > :is(circle, path)').evaluate(elem => {
      const canvas = window.svgEditor.svgCanvas
      canvas.selectOnly([elem], true)
      canvas.alignSelectedElements('l', 'page')
      const paper = document.querySelector('#canvasBackground > rect')
      const edge = new DOMPoint(paper.getBBox().x, 0).matrixTransform(paper.getScreenCTM())
      const box = elem.getBBox()
      const center = new DOMPoint(box.x + 30, box.y + 30).matrixTransform(elem.getScreenCTM())
      return center.x - edge.x
    })
    expect(distance).toBeCloseTo(30, 1)
  })
}

test('page alignment accounts for individual CSS scale on a layer', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="-50 -20 640 480">
    <style>#front { scale: 2 }</style>
    <g class="layer" id="front"><title>Front</title>
      <rect id="box" x="50" y="30" width="44" height="28"/>
    </g>
  </svg>`)
  const box = page.locator('#box')
  const check = async () => {
    const gaps = await box.evaluate(el => {
      const rect = el.getBoundingClientRect()
      const paper = document.querySelector('#canvasBackground > rect')
      const { x, y, height } = paper.getBBox()
      const corner = new DOMPoint(x, y + height).matrixTransform(paper.getScreenCTM())
      return [rect.left - corner.x, rect.bottom - corner.y]
    })
    expect(gaps[0]).toBeCloseTo(0, 1)
    expect(gaps[1]).toBeCloseTo(0, 1)
  }
  await box.evaluate(el => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([el], true)
    canvas.alignSelectedElements('l', 'page')
    canvas.alignSelectedElements('b', 'page')
  })
  await check()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await check()
})
