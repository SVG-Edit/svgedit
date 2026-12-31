import { test, expect } from './fixtures.js'
import { visitAndApproveStorage } from './helpers.js'

const source = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><text id="place" y="40">Zürich, 東京</text></svg>'

test('a UTF-8 SVG data URI can initialize the editor through the source parameter', async ({ page }) => {
  const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)
  await page.goto('/index.html?' + new URLSearchParams({ source: uri }))
  await expect(page.locator('#svgcontent #place')).toHaveText('Zürich, 東京')
})

test('the data URI API accepts UTF-8 text and base64 and keeps the drawing on invalid input', async ({ page }) => {
  await visitAndApproveStorage(page)
  const load = uri => page.evaluate(uri => window.svgEditor.loadFromDataURI(uri, { noAlert: true }), uri)
  await load('data:image/svg+xml;utf8,' + encodeURIComponent(source))
  await expect(page.locator('#place')).toHaveText('Zürich, 東京')
  const updated = source.replace('Zürich', 'München')
  const payload = Buffer.from(updated).toString('base64')
  await load('data:IMAGE/SVG+XML;charset=UTF-8;base64,' + encodeURIComponent(payload))
  await expect(page.locator('#place')).toHaveText('München, 東京')
  await expect(load('data:image/svg+xml;charset=utf-8,%C3')).rejects.toThrow()
  await expect(load('data:text/plain,' + encodeURIComponent(source))).rejects.toThrow()
  await expect(page.locator('#place')).toHaveText('München, 東京')
  await expect(page.locator('se-elix-alert-dialog')).toHaveCount(0)
})

test('a bad data URI reports a loading error without blocking the next drawing', async ({ page }) => {
  await visitAndApproveStorage(page)
  await page.evaluate(() => window.svgEditor.loadFromDataURI('data:image/svg+xml;base64,!'))
  const dialog = page.locator('se-elix-alert-dialog')
  await expect(dialog).toContainText('Unable to load SVG')
  await dialog.getByRole('button', { name: 'Ok' }).click()
  await page.evaluate(uri => window.svgEditor.loadFromDataURI(uri), 'data:image/svg+xml;base64,' + Buffer.from(source).toString('base64'))
  await expect(page.locator('#place')).toHaveText('Zürich, 東京')
})
