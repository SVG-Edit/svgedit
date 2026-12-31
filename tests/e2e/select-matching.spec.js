import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320">
  <g class="layer"><title>Background</title>
    <rect id="otherLayer" x="300" y="30" width="40" height="40" fill="red"/>
  </g>
  <g class="layer" fill="red"><title>Artwork</title>
    <rect id="source" x="30" y="30" width="40" height="40" stroke="navy"/>
    <circle id="match" cx="120" cy="50" r="20" style="fill:#ff0000"/>
    <rect id="contrast" x="180" y="30" width="40" height="40" fill="orange"/>
    <a href="drawing.svg"><circle id="linked" cx="250" cy="50" r="20" fill="orange" stroke="#000080"/></a>
    <rect id="hidden" width="20" height="20" display="none"/>
    <circle id="invisible" cx="360" cy="50" r="20" visibility="hidden"/>
    <g id="inside"><rect id="nested" x="30" y="120" width="40" height="40"/>
      <circle id="nestedMatch" cx="120" cy="140" r="20"/></g>
  </g>
</svg>`

for (const [command, expected] of [
  ['fill', ['match', 'source']],
  ['stroke', ['linked', 'source']],
  ['type', ['contrast', 'source']]
]) {
  test('select same ' + command + ' stays in the active layer and skips hidden objects', async ({ page }) => {
    await visitAndApproveStorage(page)
    await setSvgSource(page, drawing)
    const undoCount = () => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
    const before = await undoCount()
    await page.locator('#svgcontent #source').click({ button: 'right' })
    await page.locator('#se-same-' + command).click()
    expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id).sort())).toEqual(expected)
    expect(await undoCount()).toBe(before)
  })
}

test('matching paint inside a group leaves wireframe on and other shapes alone', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing)
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.setContext('inside')
    document.getElementById('workarea').classList.add('wireframe')
  })
  await page.locator('#nested').click({ button: 'right', position: { x: 1, y: 1 } })
  await page.locator('#se-same-fill').click()
  await expect(page.locator('#workarea')).toHaveClass(/wireframe/)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id).sort())).toEqual(['nested', 'nestedMatch'])
})

test('links with titles participate without selecting part of a multi-shape link', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing)
  await page.evaluate(() => {
    const link = document.getElementById('linked').parentNode
    link.id = 'withTitle'
    const title = document.createElementNS(link.namespaceURI, 'title')
    title.textContent = 'Open drawing'
    link.prepend('\n', title)
    const other = link.cloneNode(true)
    other.id = 'twoShapes'
    other.querySelector('circle').removeAttribute('id')
    other.append(other.querySelector('circle').cloneNode(true))
    link.after(other)
  })
  await page.locator('#svgcontent #source').click({ button: 'right' })
  await page.locator('#se-same-stroke').click()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id).sort())).toEqual(['source', 'withTitle'])
})

test('matching ignores a hidden layer even if its selection is still active', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing)
  await page.locator('#svgcontent #source').click({ button: 'right' })
  await page.locator('#svgcontent #source').evaluate(el => { el.parentNode.style.display = 'none' })
  await page.locator('#se-same-fill').click()
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(el => el.id))).toEqual(['source'])
})
