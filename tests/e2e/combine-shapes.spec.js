import { expect, test } from './fixtures.js'
import { setSvgSource, visitAndApproveStorage } from './helpers.js'

const open = (page, shapes) => setSvgSource(page,
  `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg"><g class="layer"><title>Layer 1</title>${shapes}</g></svg>`)

const select = (page, ids) => page.evaluate(ids => {
  const { svgCanvas } = window.svgEditor
  svgCanvas.selectOnly(ids.map(id => svgCanvas.getElement(id)), true)
}, ids)

/** Which of the points, in units of the drawing, the shape covers. */
const covers = (page, id, points) => page.evaluate(({ id, points }) => {
  const elem = window.svgEditor.svgCanvas.getElement(id)
  const matrix = elem.getScreenCTM().inverse().multiply(elem.closest('.layer').getScreenCTM())
  return points.map(([x, y]) => elem.isPointInFill(new DOMPoint(x, y).matrixTransform(matrix)))
}, { id, points })

const ids = page => page.evaluate(() =>
  [...window.svgEditor.svgCanvas.getSvgContent().querySelectorAll('.layer > :not(title)')].map(({ id }) => id))

/** The colors in the part of the shape at the bottom that nothing covers. */
const colors = page => page.evaluate(async () => {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(window.svgEditor.svgCanvas.getSvgString())
  await image.decode()
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0)
  return [[105, 105], [105, 155], [125, 130], [145, 155], [195, 105], [170, 120]]
    .flatMap(([x, y]) => [...context.getImageData(x, y, 1, 1).data])
})

const expectColors = async (page, expected) => {
  const actual = await colors(page)
  expect(Math.max(...actual.map((value, i) => Math.abs(value - expected[i])))).toBeLessThan(6)
}

const combine = (page, operation) => page.locator(`#tool_combine_${operation}`).click()

const squares = '<rect id="a" x="100" y="100" width="100" height="100" fill="#ff0000" stroke="#0000ff" stroke-width="4"/>' +
  '<rect id="other" x="400" y="300" width="20" height="20"/>' +
  '<rect id="b" x="150" y="150" width="100" height="100" fill="#00ff00"/>'

test.describe('Combine shapes', () => {
  test.beforeEach(async ({ page }) => {
    await visitAndApproveStorage(page)
  })

  // Only in a, in both, only in b, in neither
  const points = [[110, 110], [175, 175], [240, 240], [240, 110]]
  for (const [operation, expected] of Object.entries({
    union: [true, true, true, false],
    subtract: [true, false, false, false],
    intersect: [false, true, false, false],
    exclude: [true, false, true, false]
  })) {
    test(`${operation} makes one path that looks like the shape at the bottom`, async ({ page }) => {
      await open(page, squares)
      // The order of the selection doesn't matter
      await select(page, ['b', 'a'])
      await combine(page, operation)

      expect(await ids(page)).toEqual(['a', 'other'])
      expect(await covers(page, 'a', points)).toEqual(expected)
      const path = page.locator('#a')
      await expect(path).toHaveAttribute('fill', '#ff0000')
      await expect(path).toHaveAttribute('stroke-width', '4')
      expect(await path.evaluate(({ localName }) => localName)).toBe('path')
      await expect(path).not.toHaveAttribute('width')
      expect(await page.evaluate(() => window.svgEditor.svgCanvas.getSelectedElements().map(({ id }) => id))).toEqual(['a'])

      await page.locator('#tool_undo').click()
      expect(await ids(page)).toEqual(['a', 'other', 'b'])
      expect(await page.locator('#a').evaluate(({ localName }) => localName)).toBe('rect')
      await page.locator('#tool_redo').click()
      expect(await ids(page)).toEqual(['a', 'other'])
      expect(await covers(page, 'a', points)).toEqual(expected)
    })
  }

  test('writes short path data and closes it', async ({ page }) => {
    await open(page, squares)
    await select(page, ['a', 'b'])
    await combine(page, 'intersect')
    await expect(page.locator('#a')).toHaveAttribute('d', /^M\d+ \d+(L\d+ \d+){3}Z$/)
  })

  test('keeps curves', async ({ page }) => {
    await open(page, '<rect id="a" x="100" y="100" width="100" height="100"/><circle id="b" cx="200" cy="150" r="50"/>')
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    expect(await covers(page, 'a', [[248, 150], [235, 186], [234, 183], [248, 110]])).toEqual([true, false, true, false])
    await expect(page.locator('#a')).toHaveAttribute('d', /C/)
  })

  test('reads the transforms of the shapes and keeps the one of the bottom shape', async ({ page }) => {
    await open(page,
      '<rect id="a" x="100" y="100" width="100" height="20" transform="rotate(90 150 110)"/>' +
      '<path id="b" d="M0 0A10 10 0 0 1 20 0Z" transform="matrix(5 0 0 -2.5 100 100)"/>')
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    await expect(page.locator('#a')).toHaveAttribute('transform', 'rotate(90 150 110)')
    expect(await covers(page, 'a', [[150, 65], [150, 158], [150, 122], [110, 105], [190, 105], [110, 122], [110, 95], [165, 140]]))
      .toEqual([true, true, true, true, true, false, false, false])
  })

  test('combines more than two shapes, open lines and shapes with holes', async ({ page }) => {
    await open(page,
      '<path id="a" fill-rule="evenodd" d="M100 100h100v100h-100zm20 20h60v60h-60z"/>' +
      '<polyline id="b" points="140,140 160,140 160,160 140,160"/>' +
      '<path id="c" d="M300 100h50v50m50 0h50v50"/>')
    await select(page, ['a', 'b', 'c'])
    await combine(page, 'union')
    expect(await ids(page)).toEqual(['a'])
    // The rim, the hole, the shape in the hole and both sub-paths, of which the second starts next to the end of the first
    expect(await covers(page, 'a', [[110, 150], [130, 150], [150, 150], [340, 110], [440, 160], [410, 190]]))
      .toEqual([true, false, true, true, true, false])
  })

  test('changes nothing when nothing would be left', async ({ page }) => {
    await open(page, squares)
    await select(page, ['a', 'other'])
    await combine(page, 'intersect')
    await expect(page.locator('se-elix-alert-dialog')).toContainText('Nothing would be left')
    expect(await ids(page)).toEqual(['a', 'other', 'b'])
    await expect(page.locator('#a')).toHaveAttribute('width', '100')
  })

  test('says when the outline of a shape cannot be read', async ({ page }) => {
    await open(page, squares.replace('id="a"', 'id="a" transform="scale(0)"'))
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    await expect(page.locator('se-elix-alert-dialog')).toContainText('could not be read')
    expect(await ids(page)).toEqual(['a', 'other', 'b'])
  })

  test('says when the outlines of the shapes are too complex', async ({ page }) => {
    // Every line of one shape crosses every line of the other one
    const zigzag = (count, getPoint) => Array.from({ length: count }, (_, i) => getPoint(100 + i * 200 / count, i % 2 * 200 + 100)).join(' ')
    const shapes = count => `<polygon id="a" points="${zigzag(count, (x, y) => `${x},${y}`)}"/>` +
      `<polygon id="b" points="${zigzag(count, (x, y) => `${y},${x}`)}"/>`

    await open(page, shapes(200))
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    await expect(page.locator('se-elix-alert-dialog')).toContainText('cross too often')
    expect(await ids(page)).toEqual(['a', 'b'])
  })

  test('combines detailed shapes that rarely cross', async ({ page }) => {
    const circle = (id, cx) => `<polygon id="${id}" points="${Array.from({ length: 2000 }, (_, i) =>
      `${cx + 100 * Math.cos(i * Math.PI / 1000)},${200 + 100 * Math.sin(i * Math.PI / 1000)}`).join(' ')}"/>`

    await open(page, circle('a', 200) + circle('b', 250))
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    await expect(page.locator('#a')).toHaveAttribute('d', /^M/)
    expect(await ids(page)).toEqual(['a'])
    expect(await covers(page, 'a', [[110, 200], [225, 200], [340, 200], [360, 200]])).toEqual([true, true, true, false])
  })

  test('keeps linked copies of the shapes', async ({ page }) => {
    await open(page, squares.replace(/(<rect id="b".*)$/, '<a href="https://example.com">$1</a>') +
      '<use id="copy" href="#b" x="100"/>')
    const copy = () => page.evaluate(() => {
      const { x, y, width, height } = window.svgEditor.svgCanvas.getElement('copy').getBBox()
      return [x, y, width, height]
    })
    const countDefs = () => page.evaluate(() => window.svgEditor.svgCanvas.getSvgContent().querySelectorAll('defs').length)
    // Firefox already has one here
    const defsBefore = await countDefs()
    await select(page, ['a', 'b'])
    await combine(page, 'subtract')
    expect(await ids(page)).toEqual(['a', 'other', 'copy'])
    expect(await copy()).toEqual([250, 150, 100, 100])
    await page.locator('#tool_undo').click()
    expect(await page.locator('#b').evaluate(({ parentNode }) => parentNode.localName)).toBe('a')
    expect(await countDefs()).toBe(defsBefore)
    await page.locator('#tool_redo').click()
    expect(await copy()).toEqual([250, 150, 100, 100])

    const saved = await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString())
    await setSvgSource(page, saved)
    expect(await copy()).toEqual([250, 150, 100, 100])
  })

  for (const operation of ['union', 'subtract', 'intersect', 'exclude']) {
    test(`keeps linked copies of a link around the shapes after ${operation}`, async ({ page }) => {
      await open(page, squares.replace(/(<rect id="b".*)$/, '<a id="hot" href="https://example.com">$1' +
        '<rect id="c" x="180" y="180" width="100" height="100"/></a>') +
        '<use id="copy" href="#hot" x="200"/><use id="copy-b" href="#b" y="200"/>')
      const copies = () => page.evaluate(() => ['copy', 'copy-b'].map(id => {
        const { x, y, width, height } = window.svgEditor.svgCanvas.getElement(id).getBBox()
        return [x, y, width, height]
      }))
      const before = [[350, 150, 130, 130], [150, 350, 100, 100]]
      expect(await copies()).toEqual(before)
      await select(page, ['a', 'b', 'c'])
      await combine(page, operation)
      expect(await ids(page)).toEqual(['a', 'other', 'copy', 'copy-b'])
      expect(await copies()).toEqual(before)
      await page.locator('#tool_undo').click()
      expect(await ids(page)).toEqual(['a', 'other', 'hot', 'copy', 'copy-b'])
      expect(await copies()).toEqual(before)
      await page.locator('#tool_redo').click()
      expect(await copies()).toEqual(before)

      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      expect(await copies()).toEqual(before)
    })
  }

  for (const [name, content] of [
    ['title', '<title>Go</title>'],
    ['description', '<desc>Go</desc>'],
    ['comment', '<!-- Go -->'],
    ['style sheet', '<style>#b { fill: lime }</style>'],
    ['gradient', '<defs><linearGradient id="g"><stop stop-color="#f00"/></linearGradient></defs><style>#b { fill: url(#g) }</style>']
  ]) {
    test(`keeps a linked copy of a link with a ${name}`, async ({ page }) => {
      await open(page, squares.replace(/(<rect id="b".*)$/, `<a id="hot" href="https://example.com">${content}$1</a>`) +
        '<use id="copy" href="#hot" x="200"/>')
      const copy = () => page.evaluate(() => {
        const { width, height } = window.svgEditor.svgCanvas.getElement('copy').getBBox()
        return [width, height]
      })
      await select(page, ['a', 'b'])
      await combine(page, 'union')
      expect(await ids(page)).toEqual(['a', 'other', 'copy'])
      expect(await copy()).toEqual([100, 100])
      await page.locator('#tool_undo').click()
      expect(await ids(page)).toEqual(['a', 'other', 'hot', 'copy'])
      expect(await copy()).toEqual([100, 100])
      await page.locator('#tool_redo').click()
      expect(await copy()).toEqual([100, 100])

      await setSvgSource(page, await page.evaluate(() => window.svgEditor.svgCanvas.getSvgString()))
      expect(await copy()).toEqual([100, 100])
    })
  }

  test('keeps other shapes of a link and removes a link with only a title', async ({ page }) => {
    await open(page, squares.replace(/(<rect id="b".*)$/, '<a id="hot" href="https://example.com"><title>Go</title>$1' +
      '<rect id="c" x="300" y="300" width="50" height="50"/></a>') + '<use id="copy" href="#hot" x="200"/>')
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    expect(await ids(page)).toEqual(['a', 'other', 'hot', 'copy'])
    await expect(page.locator('#hot > #c')).toHaveCount(1)
    await expect(page.locator('#hot > #b')).toHaveCount(0)

    await open(page, squares.replace(/(<rect id="b".*)$/, '<a id="hot" href="https://example.com"><title>Go</title>$1</a>'))
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    expect(await ids(page)).toEqual(['a', 'other'])
    await page.locator('#tool_undo').click()
    expect(await ids(page)).toEqual(['a', 'other', 'hot'])
    await expect(page.locator('#hot > title + #b')).toHaveCount(1)
  })

  test('keeps the look from a style sheet and the size of dashes', async ({ page }) => {
    await open(page, '<style>rect { fill: rgb(1, 2, 3); stroke-width: 7px }</style>' +
      '<rect id="a" x="100" y="100" width="100" height="100" stroke="#000" stroke-dasharray="10" pathLength="100"/>' +
      '<path id="b" d="M200 100h100v100h-100z"/>')
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    const path = page.locator('#a')
    await expect(path).toHaveCSS('fill', 'rgb(1, 2, 3)')
    await expect(path).toHaveCSS('stroke-width', '7px')
    // The outline is 600 long instead of 400
    await expect(path).toHaveAttribute('pathLength', '150')
  })

  for (const [name, source, paint] of [
    ['linear', '<linearGradient id="g" x1="0.2" y1="0" x2="1" y2="0.7">', 'fill="url(#g)"'],
    ['turned linear', '<linearGradient id="g" gradientTransform="rotate(30 0.5 0.5)">', 'fill="url(#g)"'],
    ['radial', '<radialGradient id="g" cx="0.4" r="0.6">', 'fill="url(#g)"'],
    ['turned radial', '<radialGradient id="g" gradientTransform="rotate(30) scale(1 0.5)">', 'style="fill: url(#g)"'],
    ['user space', '<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="100" x2="200">', 'fill="url(#g)"']
  ]) {
    test(`keeps a ${name} gradient in its place`, async ({ page }) => {
      const end = `</${source.slice(1, 15)}>`
      await open(page, `<defs>${source}<stop stop-color="#f00"/><stop offset="1" stop-color="#00f"/>${end}</defs>` +
        `<rect id="a" x="100" y="100" width="100" height="60" ${paint}/>` +
        '<rect id="b" x="150" y="130" width="150" height="150"/>')
      const before = await colors(page)
      await select(page, ['a', 'b'])
      await combine(page, 'union')
      await expectColors(page, before)
      await page.locator('#tool_undo').click()
      await expect(page.locator('#svgcontent linearGradient, #svgcontent radialGradient')).toHaveCount(1)
      await page.locator('#tool_redo').click()
      await expectColors(page, before)
    })
  }

  for (const type of ['linear', 'radial']) {
    test(`keeps the style sheet colors of a shared ${type} gradient after reopening`, async ({ page }) => {
      await open(page, '<style>#s1 { stop-color: #f00 } #g stop + stop { stop-color: #00f }</style>' +
        `<defs><${type}Gradient id="g"><stop id="s1"/><stop offset="1"/></${type}Gradient></defs>` +
        '<rect id="a" x="100" y="100" width="100" height="60" fill="url(#g)"/>' +
        '<rect id="b" x="150" y="130" width="150" height="150"/>' +
        '<rect id="c" x="400" y="100" width="100" height="60" fill="url(#g)"/>')
      const before = await colors(page)
      await select(page, ['a', 'b'])
      await combine(page, 'union')
      await expectColors(page, before)
      await page.evaluate(() => {
        const { svgCanvas } = window.svgEditor
        svgCanvas.setSvgString(svgCanvas.getSvgString())
      })
      await expectColors(page, before)
    })
  }

  test('combines a circle that is sized by a style sheet', async ({ page }) => {
    await open(page, '<style>#a { cx: 150px; cy: 150px; r: 50px }</style><circle id="a" r="5"/>' +
      '<rect id="b" x="150" y="100" width="100" height="100"/>')
    await select(page, ['a', 'b'])
    await combine(page, 'union')
    const box = await page.evaluate(() => {
      const { x, y, width, height } = window.svgEditor.svgCanvas.getElement('a').getBBox()
      return [x, y, width, height].map(Math.round)
    })
    expect(box).toEqual([100, 100, 150, 100])
  })

  test('is not offered for shapes without an area', async ({ page }) => {
    await open(page, squares + '<rect id="flat" x="100" y="100" width="100" height="0"/>')
    await select(page, ['a', 'flat'])
    await expect(page.locator('#tool_combine_union')).toBeHidden()
    await select(page, ['a', 'b'])
    await expect(page.locator('#tool_combine_union')).toBeVisible()
  })

  test('is only offered for several shapes', async ({ page }) => {
    await open(page, squares + '<text id="t" x="20" y="40">Text</text><line id="l" x1="0" y1="0" x2="9" y2="9" stroke="#000"/>')
    for (const [selection, visible] of [[['a'], false], [['a', 'b'], true], [['a', 'b', 't'], false], [['a', 'l'], false]]) {
      await select(page, selection)
      await expect(page.locator('#tool_combine_union')).toBeVisible({ visible })
    }
  })
})
