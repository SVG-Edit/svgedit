import { strict as assert } from 'node:assert'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import { sanitizeSvg } from '../../packages/svgcanvas/core/sanitize.js'

describe('inline styles of embedded HTML', function () {
  const open = (style) => {
    const { documentElement: drawing } = new DOMParser().parseFromString(
      `<svg xmlns="${NS.SVG}"><foreignObject width="9" height="9"><div xmlns="${NS.HTML}">Label</div></foreignObject></svg>`,
      'image/svg+xml')
    const div = drawing.querySelector('div')
    div.setAttribute('style', style)
    sanitizeSvg(drawing)
    return div
  }

  it('sanitizeSvg() keeps layout and text formatting', function () {
    const div = open('display: flex; padding-top: 130px; width: 118px; color: red; font-size: 12px; text-align: center')
    assert.deepEqual([...div.attributes].map(attr => attr.name), ['xmlns', 'style'])
    const { display, paddingTop, width, color, fontSize, textAlign } = div.style
    assert.deepEqual([display, paddingTop, width, color, fontSize, textAlign], ['flex', '130px', '118px', 'red', '12px', 'center'])
  })

  it('sanitizeSvg() does not let a label leave its place or load a file', function () {
    const div = open('position: fixed; top: 0; left: 0; z-index: 9; background-image: url(https://example.com/a.png); ' +
      'cursor: url(https://example.com/a.cur), auto; content: url(https://example.com/a.png); color: red')
    assert.equal(div.getAttribute('style'), 'color: red;')
  })

  it('sanitizeSvg() keeps variables and the properties that use them', function () {
    const { style } = open('--accent: red; --size: 2px; color: var(--accent); border: var(--size) solid var(--accent); background: var(--accent)')
    assert.equal(style.getPropertyValue('--accent'), 'red')
    assert.equal(style.getPropertyValue('--size'), '2px')
    assert.equal(style.color, 'var(--accent)')
    assert.equal(style.border, 'var(--size) solid var(--accent)')
    assert.equal(style.backgroundColor, 'var(--accent)')
    assert.equal(style.backgroundImage, '')
  })

  it('sanitizeSvg() removes a variable that names a file', function () {
    for (const value of ['url(https://example.com/a.png)', 'URL( "a.png" )', String.raw`u\72l(a.png)`, 'image-set("a.png" 1x)',
      'src("a.png")', 'cross-fade(url(a.png), red)', '"https://example.com/a.png"']) {
      assert.equal(open(`--picture: ${value}; color: red`).getAttribute('style'), 'color: red;', value)
    }
  })

  it('sanitizeSvg() keeps only the color of a background', function () {
    const { style } = open('background: red url(https://example.com/a.png) no-repeat')
    assert.equal(style.backgroundColor, 'red')
    assert.equal(style.backgroundImage, '')
  })

  it('sanitizeSvg() keeps the priority of a declaration', function () {
    const { style } = open('width: 9px !important; background: blue !important; color: red')
    assert.deepEqual(['width', 'background-color', 'color'].map(name => style.getPropertyPriority(name)), ['important', 'important', ''])
  })

  it('sanitizeSvg() leaves no empty style behind', function () {
    assert.equal(open('position: absolute').hasAttribute('style'), false)
    assert.equal(open('').hasAttribute('style'), false)
  })
})
