import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('select same stroke width matches inherited widths regardless of paint', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <g class="layer" stroke="green" stroke-width="2"><title>Art</title>
      <rect id="source" x="20" y="20" width="40" height="40"/>
      <circle id="blue" cx="100" cy="40" r="20" style="stroke: blue; stroke-width: 1.5pt"/>
      <rect id="thin" x="140" y="20" width="40" height="40" stroke-width="1"/>
      <rect id="plain" x="200" y="20" width="40" height="40" stroke="none"/>
      <circle id="hidden" cx="280" cy="40" r="20" visibility="hidden"/>
    </g>
  </svg>`)
  await page.locator('#svgcontent #source').click({ button: 'right' })
  await page.locator('#se-same-stroke-width').click({ timeout: 5000 })
  const selected = await page.evaluate(() =>
    window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id).sort())
  expect(selected).toEqual(['blue', 'source'])
})

test('the width command needs an outline and uses the drawing under wireframe', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <rect id="bare" x="10" y="20" width="40" height="40"/>
    <rect id="zero" x="60" y="20" width="40" height="40" stroke="green" stroke-width="0"/>
    <rect id="wide" x="120" y="20" width="40" height="40" stroke="blue" stroke-width="4"/>
    <rect id="match" x="180" y="20" width="40" height="40" stroke="red" stroke-width="4"/>
    <rect id="thin" x="240" y="20" width="40" height="40" stroke="blue" stroke-width="1"/>
  </svg>`)
  const command = page.locator('#se-same-stroke-width')
  for (const id of ['bare', 'zero']) {
    await page.locator('#' + id).click({ button: 'right' })
    await expect(command.locator('..')).toHaveClass(/disabled/)
    const box = await page.locator('#bare').boundingBox()
    await page.mouse.click(box.x - 5, box.y - 5)
  }
  await page.locator('#workarea').evaluate(el => el.classList.add('wireframe'))
  await page.locator('#wide').click({ position: { x: 1, y: 1 }, button: 'right' })
  await command.click()
  await expect(page.locator('#workarea')).toHaveClass(/wireframe/)
  expect(await page.evaluate(() =>
    window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id).sort())).toEqual(['match', 'wide'])
})

test('select same stroke width compares percentages with equivalent user lengths', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
    <g class="layer" stroke="green"><title>Art</title>
      <rect id="source" x="20" y="20" width="40" height="40" stroke-width="1%"/>
      <rect id="equal" x="100" y="20" width="40" height="40" stroke-width="4"/>
      <rect id="thin" x="180" y="20" width="40" height="40" stroke-width="1"/>
    </g>
  </svg>`)
  await page.locator('#svgcontent #source').click({ button: 'right' })
  await page.locator('#se-same-stroke-width').click()
  expect(await page.evaluate(() =>
    window.svgEditor.svgCanvas.getSelectedElements().map(elem => elem.id).sort())).toEqual(['equal', 'source'])
})
