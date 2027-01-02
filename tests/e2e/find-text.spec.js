import { test, expect } from './fixtures.js'
import { openMainMenu, setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = async page => {
  await openMainMenu(page)
  await page.locator('#tool_find_text').click()
  return page.getByRole('dialog', { name: 'Find and Replace Text' })
}

test.beforeEach(async ({ page }) => {
  await visitAndApproveStorage(page)
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <g class="layer"><title>Bus</title>
      <text id="sign" x="20" y="30"><title>Bus</title>Bu<tspan fill="red" id="accent">s stop</tspan></text>
      <text id="fare" x="20" y="60">BUS $1.50 Bus $1.50</text>
    </g>
    <g class="layer" display="none"><title>Labels</title><text id="other" x="20" y="100">Bus</text></g>
  </svg>`)
})

const undoSize = page => page.evaluate(() => window.svgEditor.svgCanvas.undoMgr.getUndoStackSize())

test('previews labels across layers and changes checked rows in a single undo step', async ({ page }) => {
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Rail')
  const rows = dialog.locator('#results label')
  await expect(rows).toHaveCount(3)
  await rows.nth(1).locator('input').uncheck()
  await dialog.getByLabel('Replace with').fill('Train')
  await expect(rows.nth(1).locator('input')).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#sign title')).toHaveText('Bus')
  await expect(page.locator('#sign')).toHaveText('BusTrain stop')
  await expect(page.locator('#accent')).toHaveText(' stop')
  await expect(page.locator('#accent')).toHaveAttribute('fill', 'red')
  await expect(page.locator('#fare')).toHaveText('BUS $1.50 Bus $1.50')
  await expect(page.locator('#other')).toHaveText('Train')
  expect(await undoSize(page)).toBe(size + 1)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#accent')).toHaveText('s stop')
  await expect(page.locator('#other')).toHaveText('Bus')
  await page.locator('#tool_redo').click()
  await expect(page.locator('#other')).toHaveText('Train')
})

test('matches case on request and treats dollar signs and punctuation literally', async ({ page }) => {
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus $1.50')
  await dialog.getByLabel('Match case').check()
  await dialog.getByLabel('Replace with').fill('Rail $&')
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#fare')).toHaveText('BUS $1.50 Rail $&')
})

test('cancelling a preview and a no-op replacement cannot change the drawing', async ({ page }) => {
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('$1.50')
  await dialog.getByLabel('Replace with').fill('$1.50')
  await expect(dialog.getByRole('button', { name: 'Replace checked' })).toBeDisabled()
  await dialog.getByLabel('Replace with').fill('')
  await expect(dialog.locator('ins')).toHaveText('BUS  Bus ')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('#fare')).toHaveText('BUS $1.50 Bus $1.50')
  expect(await undoSize(page)).toBe(size)
})

test('multiple matches across spans keep their suffixes and skip positioned line breaks', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <text id="route" y="30">B<tspan fill="red">u</tspan><tspan>s B</tspan>us stop</text>
    <text id="split" y="70"><tspan x="10">Bu</tspan><tspan x="10" dy="1.2em">s</tspan></text>
  </svg>`)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Taxi')
  await expect(dialog.locator('#results label')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#route')).toHaveText('Taxi Taxi stop')
  await expect(page.locator('#split')).toHaveText('Bus')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#route')).toHaveText('Bus Bus stop')
})

test('cancels the entire edit if a text node moves to a different label', async ({ page }) => {
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Rail')
  await expect(dialog.locator('#results label')).toHaveCount(3)
  await page.evaluate(() => document.getElementById('fare').append(document.getElementById('other').firstChild))
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#fare')).toHaveText('BUS $1.50 Bus $1.50Bus')
  await expect(page.locator('#accent')).toHaveText('s stop')
  expect(await undoSize(page)).toBe(size)
})

test('rejects oversized previews and recovers when the search narrows', async ({ page }) => {
  await page.evaluate(() => { document.getElementById('other').textContent = 'x'.repeat(80000) })
  const dialog = await open(page)
  const input = dialog.getByLabel('Find', { exact: true })
  await input.fill('x')
  await expect(dialog.locator('output')).toContainText('Preview too large')
  await expect(dialog.getByRole('button', { name: 'Replace checked' })).toBeDisabled()
  await input.fill('stop')
  await expect(dialog.locator('#results label')).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: 'Replace checked' })).toBeEnabled()
})

test('clearing a whole line keeps later labels in place through undo and reopening', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <text id="routes" x="20" y="30" font-size="20"><tspan x="20">North</tspan><tspan x="20" dy="1.2em">Bus</tspan><tspan x="20" dy="1.2em">South</tspan></text>
  </svg>`)
  const south = page.locator('#routes tspan').last()
  const y = () => south.evaluate(el => el.getStartPositionOfChar(0).y)
  const before = await y()
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  expect(await y()).toBeCloseTo(before)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#routes tspan').nth(1)).toHaveText('Bus')
  await page.locator('#tool_redo').click()
  await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
  await expect(page.locator('#routes tspan').nth(1)).toHaveText('')
  expect(await y()).toBeCloseTo(before)
})

for (const [name, lines, next = '24', following = 'South'] of [
  ['a word split by inline formatting', '<tspan x="20" dy="24">B<tspan fill="red">us</tspan></tspan>'],
  ['formatting on the following line', '<tspan x="20" dy="24">Bus</tspan>', '18', '<tspan font-weight="bold">South</tspan>'],
  ['a smaller font on the removed line', '<tspan x="20" font-size="12" dy="1.5em">Bus</tspan>'],
  ['a percentage offset on the next line', '<tspan x="20" dy="24">Bus</tspan>', '10%'],
  ['styled em spacing', '<tspan x="20" dy="1.2em" fill="blue">Bus</tspan>', '1.2em'],
  ['hidden nested text', '<tspan x="20" dy="24"><tspan display="none">Bus</tspan></tspan>'],
  ['numeric spacing', '<tspan x="20" dy="24">Bus</tspan>'],
  ['two styled lines', '<tspan x="20" dy="12px" fill="red">Bus</tspan><tspan x="20" dy="18">Bus</tspan>']
]) {
  test(`clearing imported text with ${name} preserves the next baseline`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <text id="routes" x="20" y="30" font-size="20"><tspan x="20">North</tspan>${lines}<tspan x="20" dy="${next}">${following}</tspan></text>
    </svg>`)
    const routes = page.locator('#routes')
    const south = routes.locator(':scope > tspan').last()
    const y = () => south.evaluate(el => el.getStartPositionOfChar(0).y)
    const before = await y()
    const original = await routes.textContent()
    const dialog = await open(page)
    await dialog.getByLabel('Find', { exact: true }).fill('Bus')
    await dialog.getByRole('button', { name: 'Replace checked' }).click()
    await expect(routes).toHaveText('NorthSouth')
    expect(await y()).toBeCloseTo(before)
    if (next.endsWith('em')) await expect(south).toHaveAttribute('dy', /em$/)
    if (next.endsWith('%')) await expect(south).toHaveAttribute('dy', /%$/)
    await page.locator('#tool_undo').click()
    await expect(routes).toHaveText(original)
    await expect(south).toHaveAttribute('dy', next)
    expect(await y()).toBeCloseTo(before)
    await page.locator('#tool_redo').click()
    await expect(routes).toHaveText('NorthSouth')
    expect(await y()).toBeCloseTo(before)
    await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
    await expect(routes).toHaveText('NorthSouth')
    expect(await y()).toBeCloseTo(before)
  })
}

test('clearing separate lines accounts for earlier shifts only once', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <text id="routes" x="20" y="30"><tspan x="20">North</tspan><tspan x="20" dy="12">Bus</tspan><tspan x="20" dy="10">West</tspan><tspan x="20" dy="18"><tspan display="none">Bus</tspan></tspan><tspan x="20" dy="24">South</tspan></text>
  </svg>`)
  const positions = () => page.locator('#routes > tspan').evaluateAll(lines =>
    [lines[2], lines[4]].map(line => line.getStartPositionOfChar(0).y))
  const before = await positions()
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#routes')).toHaveText('NorthWestSouth')
  expect(await positions()).toEqual(before)
})

test('empty imported spans add no spacing and absolute baselines reset it', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <text id="routes" x="20" y="30"><tspan x="20">North</tspan><tspan x="20" dy="24">Bus</tspan><tspan x="20" dy="17"></tspan><tspan x="20" dy="8">West</tspan><tspan x="20" dy="24">Bus</tspan><tspan x="20" y="100">East</tspan><tspan x="20" dy="12">South</tspan></text>
  </svg>`)
  const positions = () => page.locator('#routes tspan').evaluateAll(lines =>
    lines.filter(line => line.textContent && line.textContent !== 'Bus').map(line => line.getStartPositionOfChar(0).y))
  const before = await positions()
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#routes')).toHaveText('NorthWestEastSouth')
  expect(await positions()).toEqual(before)
})

for (const element of ['a', 'textPath']) {
  test(`a replacement stays within <${element}> even when the word has inline styling`, async ({ page }) => {
    await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
      <defs><path id="route" d="M10 80 H300"/></defs>
      <text x="20" y="50">See <${element} id="label" href="#route">Bu<tspan fill="red">s</tspan></${element}> stop</text>
    </svg>`)
    const dialog = await open(page)
    const find = dialog.getByLabel('Find', { exact: true })
    await dialog.getByLabel('Replace with').fill('Train')
    const replace = dialog.getByRole('button', { name: 'Replace checked' })
    for (const phrase of ['See Bus', 'Bus stop']) {
      await find.fill(phrase)
      await expect(dialog.locator('output')).toHaveText(/0$/)
      await expect(replace).toBeDisabled()
    }
    await find.fill('Bus')
    await replace.click()
    const label = page.locator('#svgcontent #label')
    await expect(label).toHaveText('Train')
    await expect(label.locator('..')).toHaveText('See Train stop')
    await page.locator('#tool_undo').click()
    await expect(label).toHaveText('Bus')
    await page.locator('#tool_redo').click()
    await expect(label).toHaveText('Train')
  })
}

test('zero vertical offsets do not split words in styled labels', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">
    <text id="route" y="30">Bu<tspan dy="0" fill="red">s stop</tspan></text>
    <text id="partial" y="70">Mini<tspan dy="0px">bus</tspan></text>
    <text id="split" y="110">Bu<tspan dy="1.2em">s</tspan></text>
  </svg>`)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Train')
  await dialog.getByLabel('Whole words only').check()
  await expect(dialog.locator('ins')).toHaveText(['Train stop'])
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#route')).toHaveText('Train stop')
  await expect(page.locator('#partial')).toHaveText('Minibus')
  await expect(page.locator('#split')).toHaveText('Bus')
  await page.locator('#tool_undo').click()
  await expect(page.locator('#route tspan')).toHaveText('s stop')
})

test('find keeps an animated vertical offset as a line break', async ({ page }) => {
  await page.locator('#accent').evaluate(span => {
    span.setAttribute('dy', '0')
    const shift = document.createElementNS(span.namespaceURI, 'set')
    shift.setAttribute('attributeName', 'dy')
    shift.setAttribute('to', '20')
    span.append(shift)
  })
  await expect.poll(() => page.locator('#accent').evaluate(span => span.dy.animVal[0].value)).toBe(20)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus stop')
  await expect(dialog.locator('output')).toHaveText(/0$/)
  await expect(dialog.locator('#results label')).toHaveCount(0)
})

test('whole words keep partial matches out of the preview and the edit', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200">
    <text id="labels" y="30">Business, Bu<tspan fill="red">s</tspan>, Minibus / BUS</text>
    <text id="partial" y="70">Busway</text>
    <text id="link" y="110">Mini<a href="#labels">Bus</a></text>
  </svg>`)
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Train')
  const previews = dialog.locator('ins')
  await expect(previews).toHaveText(['Traininess, Train, MiniTrain / Train', 'Trainway', 'Train'])
  const words = dialog.getByLabel('Whole words only')
  await words.check()
  await expect(previews).toHaveText(['Business, Train, Minibus / Train'])
  await dialog.getByLabel('Match case').check()
  await expect(previews).toHaveText(['Business, Train, Minibus / BUS'])
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#labels')).toHaveText('Business, Train, Minibus / BUS')
  await expect(page.locator('#partial')).toHaveText('Busway')
  await expect(page.locator('#link a')).toHaveText('Bus')
  expect(await undoSize(page)).toBe(size + 1)
  await page.locator('#tool_undo').click()
  await expect(page.locator('#labels tspan')).toHaveText('s')
  await page.locator('#tool_redo').click()
  await expect(page.locator('#labels')).toHaveText('Business, Train, Minibus / BUS')
})

test('whole words recognize script boundaries and overlapping phrases', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200">
    <text y="30">घर घराना घर।</text>
    <text y="70">cafe cafe\u0301</text>
    <text y="110">minibus bus bus</text>
  </svg>`)
  const dialog = await open(page)
  await dialog.getByLabel('Whole words only').check()
  await dialog.getByLabel('Replace with').fill('X')
  const find = dialog.getByLabel('Find', { exact: true })
  for (const [query, preview] of [['घर', 'X घराना X।'], ['cafe', 'X cafe\u0301'], ['bus bus', 'minibus X']]) {
    await find.fill(query)
    await expect(dialog.locator('ins')).toHaveText([preview])
  }
})

test('literal search still works without browser word segmentation', async ({ page }) => {
  await page.evaluate(() => { Intl.Segmenter = undefined })
  const dialog = await open(page)
  await expect(dialog.getByLabel('Whole words only')).toHaveCount(0)
  await dialog.getByLabel('Find', { exact: true }).fill('Bu')
  await dialog.getByLabel('Replace with').fill('Tram')
  await dialog.getByLabel('Match case').check()
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#fare')).toHaveText('BUS $1.50 Trams $1.50')
})

test('only whole matches count toward the replacement limit', async ({ page }) => {
  await page.evaluate(() => { document.getElementById('other').textContent = 'Minibus '.repeat(3000) + 'Bus' })
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Train')
  await expect(dialog.locator('output')).toContainText('Preview too large')
  await dialog.getByLabel('Whole words only').check()
  await expect(dialog.locator('ins').last()).toHaveText(/Minibus Train$/)
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#other')).toHaveText('Minibus '.repeat(3000) + 'Train')
})

test('whole words recheck the text next to a link before applying the preview', async ({ page }) => {
  await setSvgSource(page, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
    <text id="title" y="30">Bus</text>
    <text id="stop" y="60">Next <a href="#title">Bus</a></text>
  </svg>`)
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Whole words only').check()
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Train')
  await expect(dialog.locator('ins')).toHaveText(['Train', 'Train'])
  await page.evaluate(() => { document.getElementById('stop').firstChild.data = 'Mini' })
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(page.locator('#stop')).toHaveText('MiniBus')
  await expect(page.locator('#title')).toHaveText('Bus')
  expect(await undoSize(page)).toBe(size)
})

for (const [name, replacement, lockOnSelection] of [
  ['a layer locked after preview', 'Rail', false],
  ['a locked match with identical replacement text', 'Bus', false],
  ['a layer locked by a selection listener', 'Rail', true]
]) {
  test(`${name} cancels the entire replacement`, async ({ page }) => {
    const dialog = await open(page)
    await dialog.getByLabel('Find', { exact: true }).fill('Bus')
    await dialog.getByLabel('Replace with').fill(replacement)
    await expect(dialog.locator('#results label')).toHaveCount(3)
    await page.evaluate(lockOnSelection => {
      const canvas = window.svgEditor.svgCanvas
      const lock = () => canvas.getCurrentDrawing().setLayerLocked('Labels', true)
      if (lockOnSelection) canvas.bind('selected', lock)
      else lock()
    }, lockOnSelection)
    const size = await undoSize(page)
    await dialog.getByRole('button', { name: 'Replace checked' }).click()
    await expect(dialog).toBeHidden()
    expect(await page.locator('#fare').textContent()).toBe('BUS $1.50 Bus $1.50')
    expect(await page.locator('#other').textContent()).toBe('Bus')
    expect(await page.locator('#sign').textContent()).toBe('BusBus stop')
    expect(await undoSize(page)).toBe(size)
  })
}

test('Find and Replace cancels if a new span splits a previewed match', async ({ page }) => {
  const size = await undoSize(page)
  const dialog = await open(page)
  await dialog.getByLabel('Find', { exact: true }).fill('Bus')
  await dialog.getByLabel('Replace with').fill('Rail')
  await expect(dialog.locator('#results label')).toHaveCount(3)
  await page.locator('#accent').evaluate(accent => {
    const span = document.createElementNS(accent.namespaceURI, 'tspan')
    span.textContent = 'ilding'
    accent.before(span)
  })
  await dialog.getByRole('button', { name: 'Replace checked' }).click()
  await expect(dialog).toBeHidden()
  expect(await page.locator('#sign').textContent()).toBe('BusBuildings stop')
  expect(await page.locator('#other').textContent()).toBe('Bus')
  expect(await undoSize(page)).toBe(size)
})
