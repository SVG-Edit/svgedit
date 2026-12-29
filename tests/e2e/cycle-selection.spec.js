import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('keyboard cycling skips hidden artwork and continues past a linked shape', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <rect id="first" width="20" height="30"/>
      <rect id="hidden" display="none" width="20" height="30"/>
      <a href="detail.svg"><circle id="linked" cx="60" cy="20" r="10"/></a>
      <path visibility="hidden" d="M10 10H40"/>
      <rect id="last" x="80" width="20" height="30"/>
    </g>
  </svg>`)
  await page.evaluate(() => {
    window.svgEditor.svgCanvas.clearSelection()
    document.activeElement.blur()
  })
  const ids = []
  for (const key of ['Shift+p', 'Shift+p', 'Shift+p', 'Shift+p', 'Shift+o']) {
    await page.keyboard.press(key)
    ids.push(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements()[0]?.id))
  }
  expect(ids).toEqual(['first', 'linked', 'last', 'first', 'last'])
})

test('cycling within a hidden parent does not select its children', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer"><title>Art</title>
      <g id="group"><rect width="20" height="30"/></g>
    </g>
  </svg>`)
  const empty = await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.setContext('group')
    canvas.getCurrentDrawing().getCurrentLayer().style.display = 'none'
    canvas.clearSelection()
    canvas.cycleElement(true)
    return !canvas.getSelectedElements()[0]
  })
  expect(empty).toBe(true)
})
