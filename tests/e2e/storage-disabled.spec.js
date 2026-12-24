import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { clickCanvas, openMainMenu } from './helpers.js'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <g><title>Layer 1</title><rect id="storage-test-rect" x="40" y="40" width="80" height="60" fill="#123456" /></g>
</svg>`

for (const mode of ['denied', 'read denied', 'full']) {
  test(`edits, copies and downloads an SVG when storage is ${mode}`, async ({ page }) => {
    if (mode === 'full') {
      await page.addInitScript(() => {
        document.cookie = 'svgeditstore=prefsAndContent; path=/'
        Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError') }
        delete window.showOpenFilePicker
        delete window.showSaveFilePicker
      })
    } else {
      await page.addInitScript((mode) => {
        const deny = () => { throw new DOMException('Site storage is denied', 'SecurityError') }
        if (mode === 'read denied') {
          Storage.prototype.getItem = deny
        } else {
          Object.defineProperty(window, 'localStorage', { get: deny })
        }
        Object.defineProperty(window, 'sessionStorage', { get: deny })
        Object.defineProperty(document, 'cookie', { get: deny, set: deny })
        delete window.showOpenFilePicker
        delete window.showSaveFilePicker
      }, mode)
    }
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/index.html?storagePrompt=' + (mode !== 'full'))

    await expect(page.locator('#svgroot')).toBeVisible()
    await expect(page.locator('se-storage-dialog[dialog="open"]')).toHaveCount(0)
    await page.locator('#tool_source').click()
    await page.locator('#svg_source_textarea').fill(svg)
    await page.locator('#tool_source_save').click()
    await expect(page.locator('#storage-test-rect')).toBeVisible()

    await page.locator('#storage-test-rect').click({ button: 'right' })
    await page.locator('#cmenu_canvas a[href="#copy"]').click()
    await clickCanvas(page, { x: 250, y: 230 })
    await page.locator('#svgroot').click({ position: { x: 250, y: 230 }, button: 'right' })
    await page.locator('#cmenu_canvas a[href="#paste"]').click()
    await expect(page.locator('#svgcontent rect')).toHaveCount(2)

    const pasted = page.locator('#svgcontent rect:not(#storage-test-rect)')
    await expect(pasted).toHaveAttribute('width', '80')
    await expect(pasted).toHaveAttribute('height', '60')
    await expect(pasted).toHaveAttribute('fill', '#123456')
    const pastedId = await pasted.getAttribute('id')
    expect(pastedId).toBeTruthy()

    await openMainMenu(page)
    const downloading = page.waitForEvent('download')
    await page.locator('#tool_save_as').click()
    const download = await downloading
    const source = await readFile(await download.path(), 'utf8')
    const ids = await page.evaluate(source => {
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
      return Array.from(doc.querySelectorAll('rect'), rect => rect.id)
    }, source)
    expect(ids.sort()).toEqual(['storage-test-rect', pastedId].sort())
    if (mode === 'full') {
      await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')))
    }
    expect(errors).toEqual([])
  })
}

test('restores opted-in saved SVG content when storage is available', async ({ page }) => {
  await page.addInitScript((savedSvg) => {
    window.localStorage.setItem('svgedit-default', savedSvg)
    document.cookie = 'svgeditstore=prefsAndContent; path=/'
  }, svg)
  await page.goto('/index.html')
  await expect(page.locator('#storage-test-rect')).toBeVisible()
  await expect(page.locator('se-storage-dialog[dialog="open"]')).toHaveCount(0)
})
