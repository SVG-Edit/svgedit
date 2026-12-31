import { test, expect } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

test('changing two selected paths from no stroke to blue saves both arrowheads in blue', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><g class="layer">
    <title>Layer 1</title>
    <path id="one" d="M100 100H200V200Z" fill="red" stroke="none"/>
    <path id="two" d="M300 100H400V200Z" fill="red" stroke="none"/>
  </g></svg>`)
  const ids = ['one', 'two']
  // Create real extension markers without opening the dropdown, which can
  // stay open between programmatic selections. The palette click is the action under test.
  for (const id of ids) {
    await page.evaluate(id => {
      window.svgEditor.svgCanvas.selectOnly([document.getElementById(id)], true)
      document.getElementById('end_marker_list_opts').dispatchEvent(new CustomEvent('change', { detail: { value: 'rightarrow' } }))
    }, id)
  }
  const reopen = async () => setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  const checkColor = async (color, cssStroke) => {
    for (const id of ids) {
      const shape = page.locator('#' + id)
      await expect(shape).toHaveCSS('stroke', cssStroke)
      await expect(shape).toHaveAttribute('marker-end', `url(#mkr_end_${id})`)
      const head = page.locator('#mkr_end_' + id + ' path')
      await expect(head).toHaveAttribute('fill', color)
      await expect(head).toHaveAttribute('stroke', color)
    }
  }
  await reopen()
  await checkColor('none', 'none')
  await page.evaluate(ids => window.svgEditor.svgCanvas.selectOnly(ids.map(id => document.getElementById(id)), true), ids)
  expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().filter(Boolean).map(elem => elem.id).sort())).toEqual(ids)
  await page.locator('#palette #js-se-palette [data-rgb="#0000ff"]').click({ modifiers: ['Shift'] })
  await checkColor('#0000ff', 'rgb(0, 0, 255)')
  await reopen()
  await checkColor('#0000ff', 'rgb(0, 0, 255)')
})
