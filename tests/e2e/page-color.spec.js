import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const drawing = (style, content = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"${style && ` style="${style}"`}>${content}</svg>`
const save = page => page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
const expectPageColor = (page, color) => expect(page.locator('#canvasBackground > rect')).toHaveCSS('fill', color)

test('a drawing keeps the background color of its page', async ({ page }) => {
  await visitAndApproveStorage(page)
  await expectPageColor(page, 'rgb(255, 255, 255)')
  // As draw.io writes a dark page
  await setSvgSource(page, drawing('background-color: rgb(0, 0, 0);', '<text x="20" y="50" fill="#ffffff">White on black</text>'))
  await expectPageColor(page, 'rgb(0, 0, 0)')
  const saved = await save(page)
  expect(saved).toContain('style="background-color: rgb(0, 0, 0);"')

  await page.locator('#tool_undo').click()
  await expectPageColor(page, 'rgb(255, 255, 255)')
  await page.locator('#tool_redo').click()
  await expectPageColor(page, 'rgb(0, 0, 0)')

  await page.reload()
  await setSvgSource(page, saved)
  await expectPageColor(page, 'rgb(0, 0, 0)')
  expect(await save(page)).toBe(saved)

  // A new drawing starts with the page color of the editor again
  await openMainMenu(page)
  await page.locator('#tool_clear').click()
  await page.locator('se-elix-alert-dialog').getByText('Ok', { exact: true }).click()
  await expectPageColor(page, 'rgb(255, 255, 255)')
  expect(await save(page)).not.toContain('background-color')
})

test('a transparent or missing page color shows the one of the editor', async ({ page }) => {
  await visitAndApproveStorage(page)
  for (const style of ['background-color: transparent', 'background: none', 'background: url(#picture)', '']) {
    await setSvgSource(page, drawing(style))
    await expectPageColor(page, 'rgb(255, 255, 255)')
  }
  await setSvgSource(page, drawing('background: #044 url(#picture)'))
  await expectPageColor(page, 'rgb(0, 68, 68)')
  expect(await save(page)).not.toContain('picture')
})

test('an important page color stays important', async ({ page }) => {
  await visitAndApproveStorage(page)
  const styles = '<style>svg { background-color: rgb(255, 0, 0) !important; }</style>'
  await setSvgSource(page, drawing('background-color: rgb(0, 68, 68) !important;', styles))
  await expectPageColor(page, 'rgb(0, 68, 68)')
  expect(await save(page)).toContain('style="background-color: rgb(0, 68, 68) !important;"')
})

test('a page color covers the chessboard or picture that the editor is set to', async ({ page }) => {
  await visitAndApproveStorage(page)
  const picture = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  for (const [id, color, url] of [['background_pattern', 'chessboard', ''], ['background_image', '#888', picture]]) {
    const background = page.locator(`#${id}`)
    await setSvgSource(page, drawing('background-color: rgb(0, 68, 68);'))
    await page.evaluate(args => window.svgEditor.setBackground(...args), [color, url])
    await expect(background).toBeAttached()
    await expect(background).toBeHidden()
    await expectPageColor(page, 'rgb(0, 68, 68)')
    await setSvgSource(page, drawing(''))
    await expect(background).toBeVisible()
  }
})

test('importing a drawing leaves its page color behind', async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, drawing('background-color: rgb(0, 68, 68);'))
  await page.evaluate(svg => window.svgEditor.svgCanvas.importSvgString(svg),
    drawing('background-color: rgb(0, 0, 0);', '<rect width="50" height="50" fill="#ff0000"/>'))
  await expect(page.locator('#svgcontent symbol')).toHaveCount(1)
  await expectPageColor(page, 'rgb(0, 68, 68)')
  const saved = await save(page)
  expect(saved.match(/background-color[^;]*/g)).toEqual(['background-color: rgb(0, 68, 68)'])
  expect(saved).not.toContain('style=""')
})
