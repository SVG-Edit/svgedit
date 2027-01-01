import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource } from './helpers.js'

const size = page => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())
const open = async page => {
  await openMainMenu(page)
  await page.locator('#tool_design_copilot').click()
  return page.getByRole('dialog', { name: 'AI Design Copilot' })
}
const preview = async (dialog, request) => {
  await dialog.getByRole('textbox').fill(request)
  await dialog.getByText('Preview edits', { exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?extensions=ext-design-copilot&lang=en&storagePrompt=false')
  await page.locator('#tool_design_copilot').waitFor({ state: 'attached' })
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">
    <rect id="card" x="12" y="16" width="60" height="50" fill="#123456"/>
    <circle id="dot" cx="200" cy="90" r="12" fill="#123456"/>
    <text id="private" x="30" y="150" font-size="20">Private label</text>
    <g display="none"><rect id="hidden" width="20" height="20" fill="#123456"/></g>
  </svg>`)
})

test('preview and compare leave the selection untouched, Apply is one undoable edit', async ({ page }) => {
  await page.evaluate(() => {
    const canvas = window.svgEditor.svgCanvas
    canvas.selectOnly([canvas.getElement('card')], true)
  })
  const before = await size(page)
  const dialog = await open(page)
  await preview(dialog, 'Fill #abc and opacity 50%')
  await expect(dialog.getByText('Apply edits')).toBeEnabled()
  const image = dialog.locator('img')
  const contents = () => image.evaluate(async img => (await window.fetch(img.src)).text())
  expect(await contents()).toContain('fill="#aabbcc"')
  await dialog.getByText('Show original').click()
  expect(await contents()).not.toContain('#aabbcc')
  await expect(page.locator('#card')).toHaveAttribute('fill', '#123456')
  expect(await size(page)).toBe(before)
  await dialog.getByText('Show preview').click()
  await dialog.getByText('Apply edits').click()
  await expect(page.locator('#card')).toHaveAttribute('fill', '#aabbcc')
  await expect(page.locator('#card')).toHaveAttribute('opacity', '0.5')
  await expect(page.locator('#dot')).toHaveAttribute('fill', '#123456')
  expect(await size(page)).toBe(before + 1)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#card')).toHaveAttribute('fill', '#123456')
  await expect(page.locator('#card')).not.toHaveAttribute('opacity')
  await page.locator('#tool_redo').click()
  await expect(page.locator('#card')).toHaveAttribute('opacity', '0.5')
})

test('an on-device request sees only aggregate data and cannot return arbitrary edits', async ({ page }) => {
  await page.evaluate(() => {
    window.calls = []
    Object.defineProperty(window, 'LanguageModel', {
      configurable: true,
      value: {
        availability: async () => 'available',
        create: async () => ({
          prompt: async (input, options) => {
            window.calls.push({ input, schema: options.responseConstraint.type })
            return JSON.stringify(window.calls.length === 1
              ? [{ action: 'fill', target: 'all', value: 'url(https://example.org)' }]
              : [{ action: 'fill', target: 'circle', value: '#008080' }, { action: 'text-scale', target: 'text', value: 120 }])
          },
          destroy: () => { window.destroyed = (window.destroyed || 0) + 1 }
        })
      }
    })
  })
  const dialog = await open(page)
  await expect(dialog.locator('#mode')).toContainText('On-device AI ready')
  await preview(dialog, 'Try an unsupported operation')
  await expect(dialog.getByText('Apply edits')).toBeDisabled()
  await expect(dialog.locator('output')).toContainText('No supported edits')
  await preview(dialog, 'Give circles a teal fill and enlarge text by a fifth')
  await expect(dialog.getByText('Apply edits')).toBeEnabled()
  const [call, count] = await page.evaluate(() => [window.calls[1], window.destroyed])
  expect(count).toBe(2)
  expect(call.schema).toBe('array')
  expect(JSON.parse(call.input).selection).toEqual({
    objects: 3, counts: { rect: 1, circle: 1, text: 1 }, colors: expect.arrayContaining(['#123456'])
  })
  expect(call.input).not.toMatch(/private|card|svg|label/i)
  await dialog.getByText('Apply edits').click()
  await expect(page.locator('#dot')).toHaveAttribute('fill', '#008080')
  await expect(page.locator('#private')).toHaveCSS('font-size', '24px')
  await expect(page.locator('#hidden')).toHaveAttribute('fill', '#123456')
})

test('without AI, row spacing honors zoom, existing transforms and undo', async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(window, 'LanguageModel', { value: undefined, configurable: true })
    const canvas = window.svgEditor.svgCanvas
    canvas.setZoom(2)
    window.svgEditor.updateCanvas(true)
    canvas.getElement('dot').setAttribute('transform', 'translate(1 2)')
    canvas.selectOnly(['dot', 'card'].map(id => canvas.getElement(id)), true)
  })
  const dialog = await open(page)
  await expect(dialog.locator('#mode')).toContainText('Basic commands only')
  await dialog.getByText('Row 16px gap').click()
  await dialog.getByRole('textbox').press('Control+Enter')
  await dialog.getByText('Apply edits').click()
  const rect = await page.locator('#card').boundingBox()
  const circle = await page.locator('#dot').boundingBox()
  expect(circle.x - rect.x - rect.width).toBeCloseTo(32, 1)
  expect(circle.y + circle.height / 2).toBeCloseTo(rect.y + rect.height / 2, 1)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#dot')).toHaveAttribute('transform', 'translate(1 2)')
})

test('editing the prompt, cancel and stale documents cannot commit a preview', async ({ page }) => {
  const before = await size(page)
  const dialog = await open(page)
  await preview(dialog, 'Replace #123456 with #fff')
  await expect(dialog.locator('output')).toContainText('Objects changed · 2')
  await dialog.getByRole('textbox').fill('Something else')
  await expect(dialog.getByText('Apply edits')).toBeDisabled()
  await preview(dialog, 'Increase text by 20%')
  await expect(dialog.getByText('Apply edits')).toBeEnabled()
  await page.locator('#card').evaluate(el => el.setAttribute('fill', '#fff'))
  await expect(dialog.getByText('Apply edits')).toBeDisabled()
  await expect(dialog.locator('output')).toContainText('drawing changed')
  await dialog.getByText('Cancel').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('#private')).toHaveCSS('font-size', '20px')
  expect(await size(page)).toBe(before)
})

test('model download is opt-in and editing the prompt cancels an outstanding request', async ({ page }) => {
  await page.evaluate(() => {
    window.created = 0
    Object.defineProperty(window, 'LanguageModel', {
      configurable: true,
      value: {
        availability: async () => window.created ? 'available' : 'downloadable',
        create: async () => {
          window.created++
          return {
            prompt: async (input, { signal }) => new Promise((resolve, reject) => {
              window.pending = true
              signal.addEventListener('abort', () => reject(signal.reason))
            }),
            destroy: () => { window.closedSessions = (window.closedSessions || 0) + 1 }
          }
        }
      }
    })
  })
  const dialog = await open(page)
  await expect(dialog.getByText('Download model')).toBeVisible()
  expect(await page.evaluate(() => window.created)).toBe(0)
  await dialog.getByText('Download model').click()
  await expect(dialog.locator('#mode')).toContainText('On-device AI ready')
  await preview(dialog, 'Choose an ocean palette')
  await page.waitForFunction(() => window.pending)
  await preview(dialog, 'Make all circles teal')
  await expect(dialog.getByText('Apply edits')).toBeEnabled()
  expect(await page.evaluate(() => window.closedSessions)).toBe(2)
  await dialog.getByText('Apply edits').click()
  await expect(page.locator('#dot')).toHaveCSS('fill', 'rgb(0, 128, 128)')
  await expect(page.locator('#card')).toHaveAttribute('fill', '#123456')
})

test('inline styles and grouped shapes are restored exactly on undo', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
    <g id="pair"><rect id="sample" x="10" y="10" width="25" height="30"/>
    <circle id="round" cx="90" cy="40" r="10"/></g></svg>`)
  const sample = page.locator('#sample')
  await sample.evaluate(node => node.setAttribute('style', 'fill: red !important; stroke: green'))
  const style = await sample.getAttribute('style')
  const dialog = await open(page)
  await preview(dialog, 'Fill #abc and stroke width 3px')
  await dialog.getByText('Apply edits').click()
  await expect(sample).toHaveCSS('fill', 'rgb(170, 187, 204)')
  await expect(sample).toHaveCSS('stroke', 'rgb(0, 128, 0)')
  await expect(page.locator('#round')).toHaveCSS('stroke-width', '3px')
  await page.locator('#tool_undo').click()
  await expect(sample).toHaveAttribute('style', style)
  await expect(page.locator('#round')).not.toHaveAttribute('stroke-width')
})
