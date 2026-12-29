import { test, expect } from './fixtures.js'

test('ready callbacks registered while loading can open a drawing before startup finishes', async ({ page }) => {
  await page.route('**/embedded.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><link href="svgedit.css" rel="stylesheet">
    <div id="container" style="height:100vh"></div>
    <script type="module">
      import Editor from './Editor.js'
      const editor = new Editor(document.getElementById('container'))
      window.events = []
      editor.ready(async () => {
        await Promise.resolve()
        editor.ready(() => window.events.push('nested'))
        editor.loadFromString('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><circle id="logo" r="8"/></svg>')
        return 'loaded'
      }).then(value => { window.result = value })
      document.addEventListener('svgedit:ready', () => {
        window.events.push(document.querySelector('#svgcontent #logo') ? 'drawing' : 'empty')
      })
      editor.init()
    </script>`
  }))
  await page.goto('/embedded.html')
  await page.waitForFunction(() => window.events?.some(item => item !== 'nested'))
  expect(await page.evaluate(() => window.events)).toEqual(['nested', 'drawing'])
  expect(await page.evaluate(() => window.result)).toBe('loaded')
})

test('startup waits for nested work and returns each callback result', async ({ page }) => {
  await page.goto('/index.html')
  await page.waitForFunction(() => window.svgEditor?.isReady)
  const result = await page.evaluate(async () => {
    const Editor = window.svgEditor.constructor
    const editor = new Editor(document.createElement('div'))
    const log = []
    const first = editor.ready(async () => {
      const value = await editor.ready(() => 'nested')
      editor.ready(async () => {
        await new Promise(resolve => setTimeout(resolve, 0))
        log.push('inner')
      })
      return value
    })
    const second = editor.ready(() => 'second')
    await editor.runCallbacks()
    log.push('ready')
    return [await first, await second, log, editor.callbacks.length]
  })
  expect(result).toEqual(['nested', 'second', ['inner', 'ready'], 0])
})
