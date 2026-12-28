import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('pasting a foreignObject keeps its HTML', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>
    <foreignObject id="note" x="60" y="50" width="200" height="100"><div xmlns="http://www.w3.org/1999/xhtml"><h2>Title</h2><p>Some <b>bold</b> text</p></div></foreignObject></g></svg>`)
  const look = page.locator('#svgcontent foreignObject')
  const describe = () => look.evaluate(elem => [...elem.querySelectorAll('*')].map(child =>
    [child.namespaceURI, child.localName, Math.round(child.getBoundingClientRect().height)]))
  const before = await describe()
  expect(before.map(([, name]) => name)).toEqual(['div', 'h2', 'p', 'b'])

  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([document.getElementById('note')], true)
    canvas.copySelectedElements()
    canvas.deleteSelectedElements()
    canvas.pasteElements('in_place')
  })
  await expect(look).toHaveCount(1)
  expect(await describe()).toEqual(before)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())).toContain('<h2>Title</h2>')
})
