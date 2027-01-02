import { test, expect } from './fixtures.js'
import { dismissStorageDialog, setSvgSource } from './helpers.js'

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect id="piece" x="30" y="40" width="80" height="60" fill="green"/></svg>'
const enabled = '/index.html?showClipboardButtons=true&lang=en'

test('optional toolbar actions copy, cut and paste in place by keyboard with undo', async ({ page }) => {
  await page.goto(enabled)
  await dismissStorageDialog(page)
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await setSvgSource(page, svg)
  const copy = page.getByRole('button', { name: 'Copy', exact: true })
  const cut = page.getByRole('button', { name: 'Cut', exact: true })
  const paste = page.getByRole('button', { name: 'Paste in Place', exact: true })
  const parts = page.locator('#svgcontent g.layer rect')
  await expect(copy).toBeDisabled()
  await expect(cut).toBeDisabled()
  await expect(paste).toBeDisabled()
  await page.locator('#piece').click()
  await expect(copy).toBeEnabled()
  await copy.focus()
  await page.keyboard.press('Enter')
  await expect(paste).toBeEnabled()
  await paste.focus()
  await page.keyboard.press('Space')
  await expect(parts).toHaveCount(2)
  await expect(parts.last()).toHaveAttribute('x', '30')
  await expect(parts.last()).toHaveAttribute('y', '40')
  await cut.click()
  await expect(parts).toHaveCount(1)
  await expect(cut).toBeDisabled()
  await expect(paste).toBeEnabled()
  await paste.click()
  await expect(parts).toHaveCount(2)
  await page.locator('#tool_undo').click()
  await expect(parts).toHaveCount(1)
})

for (const value of ['', 'false', 'not-a-boolean']) {
  test(`clipboard controls are absent without a true option (${value || 'default'})`, async ({ page }) => {
    await page.goto('/index.html' + (value ? '?showClipboardButtons=' + value : ''))
    await dismissStorageDialog(page)
    await page.waitForFunction(() => window.svgEditor?.isReady)
    await expect(page.locator('[data-clipboard-action]')).toHaveCount(0)
  })
}

test('clipboard buttons work with storage denied without using the system clipboard', async ({ page }) => {
  await page.addInitScript(() => {
    const deny = () => { throw new DOMException('Storage denied', 'SecurityError') }
    Object.defineProperty(window, 'localStorage', { get: deny })
    Object.defineProperty(window, 'sessionStorage', { get: deny })
    window.systemClipboardAccesses = 0
    Object.defineProperty(navigator, 'clipboard', {
      get: () => {
        window.systemClipboardAccesses++
        throw new Error('Unexpected system clipboard access')
      }
    })
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(enabled)
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await setSvgSource(page, svg)
  await page.locator('#piece').click()
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.getByRole('button', { name: 'Paste in Place', exact: true }).click()
  await expect(page.locator('#svgcontent g.layer rect')).toHaveCount(2)
  expect(await page.evaluate(() => window.systemClipboardAccesses)).toBe(0)
  expect(errors).toEqual([])
})

test('an in-flight paste cannot repeat and a rejection leaves the toolbar usable', async ({ page }) => {
  await page.goto(enabled)
  await dismissStorageDialog(page)
  await page.waitForFunction(() => window.svgEditor?.isReady)
  await setSvgSource(page, svg)
  await page.locator('#piece').click()
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.evaluate(() => {
    window.pasteCalls = 0
    window.pasteAlerts = []
    window.seAlert = message => window.pasteAlerts.push(message)
    window.svgEditor.svgCanvas.pasteElements = () => {
      window.pasteCalls++
      return new Promise((resolve, reject) => {
        window.rejectPaste = reject
      })
    }
  })
  const paste = page.getByRole('button', { name: 'Paste in Place', exact: true })
  await paste.click()
  await expect(paste).toBeDisabled()
  await paste.evaluate(button => button.click())
  expect(await page.evaluate(() => window.pasteCalls)).toBe(1)
  await page.evaluate(() => window.rejectPaste(new Error('Simulated paste failure')))
  await expect(paste).toBeEnabled()
  expect(await page.evaluate(() => window.pasteAlerts)).toEqual(['The clipboard action could not be completed.'])
  await expect(page.locator('#svgcontent g.layer rect')).toHaveCount(1)
})
