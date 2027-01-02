import { strict as assert } from 'node:assert'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import { sanitizeSvg } from '../../packages/svgcanvas/core/sanitize.js'

describe('inline styles of embedded HTML', function () {
  const open = (style, sheet = '', name = 'div', attribute = 'style') => {
    const { documentElement: drawing } = new DOMParser().parseFromString(
      `<svg xmlns="${NS.SVG}"><style>${sheet}</style><foreignObject width="9" height="9"><${name} xmlns="${NS.HTML}">Label</${name}></foreignObject></svg>`,
      'image/svg+xml')
    const label = drawing.querySelector(name)
    label.setAttribute(attribute, style)
    sanitizeSvg(drawing)
    return label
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
    assert.equal(div.getAttribute('style'), 'color: red')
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
      assert.equal(open(`--picture: ${value}; color: red`).getAttribute('style'), 'color: red', value)
    }
  })

  it('sanitizeSvg() keeps no variable if a style sheet names a file that it could request', function () {
    for (const sheet of ['@font-face { font-family: Outside; src: url(a.woff2) }', String.raw`div { content: u\72l("https://example.com/a.png") }`,
      'div { content: image-set(var(--accent) 1x) }', '@import "a.css";', '@IMPORT URL( a.css );']) {
      assert.equal(open('--accent: red; color: blue', sheet).getAttribute('style'), 'color: blue', sheet)
    }
  })

  it('sanitizeSvg() keeps no font that a style sheet loads from somewhere else', function () {
    const face = family => `@media print { @font-face { font-family: ${family}; src: local("x"), url("https://example.com/a.woff2") } }`
    for (const [family, sheet] of [['Outside', face('"Outside"')], ['"OUTSIDE  font"', face('"outside  font"')], ['Arial, Outside', '@import "a.css";'],
      ['var(--family)', face('Outside')], ['"\u017f"', face('s')], ['Outside', face('"\u017f"')]]) {
      const { style } = open(`font: italic 12px ${family}; font-family: ${family} !important; width: 9px`, sheet)
      const size = family.startsWith('var') ? ['', ''] : ['italic', '12px']
      assert.deepEqual([style.fontFamily, style.fontStyle, style.fontSize, style.width], ['', ...size, '9px'], family + sheet)
    }
  })

  it('sanitizeSvg() checks the fonts of a font element too', function () {
    const sheet = '@font-face { font-family: Outside; src: url(a.woff2) }'
    for (const [face, kept, css] of [['Outside', null, sheet], ['Arial, OUTSIDE', 'Arial', sheet], ['Arial', null, '@import "a.css";'],
      ['"Open Sans", Outside', '"Open Sans", Outside', '']]) {
      assert.equal(open(face, css, 'font', 'face').getAttribute('face'), kept, face)
    }
  })

  it('sanitizeSvg() keeps the other fonts and variables', function () {
    const { style } = open('font: 12px Outside, Outside Two, Helvetica !important', '@font-face { font-family: OUTSIDE; src: url(a.woff2) }')
    assert.deepEqual([style.fontSize, style.fontFamily, style.getPropertyPriority('font-family')], ['12px', 'Outside Two, Helvetica', 'important'])
    const fonts = 'font: 12px "Open Sans"; font-family: \u5b8b\u4f53, Inside'
    for (const [sheet, style] of [
      ['@font-face { font-family: Outside; src: url(a.woff2) }', 'font: 12px "Open Sans"; font-family: Helvetica, sans-serif'],
      ['@font-face { font-family: Inside; src: url("data:font/woff2;base64,AAAA") }', `--accent: red; ${fonts}; color: var(--accent)`],
      ['div { background: url(a.png) }', fonts],
      ['path { fill: url(#paint) }', `--accent: red; ${fonts}`]
    ]) {
      assert.equal(open(style, sheet).getAttribute('style'), style, sheet)
    }
  })

  it('sanitizeSvg() keeps the order and the text of the declarations', function () {
    for (const style of ['--gap: 10px; margin: var(--gap); margin-left: 41px', 'padding-left: 9px; padding-inline-start: 41px',
      'margin-inline-start: 41px; margin-left: 9px !important', 'color: #FF0000; font-variant-numeric: tabular-nums', 'font-family: "Open Sans']) {
      assert.equal(open(style).getAttribute('style'), style)
    }
    assert.equal(open('/* a; */ COLOR : red ! Important;; width: 9px; nonsense; height: none').getAttribute('style'), 'color: red !important; width: 9px')
  })

  it('sanitizeSvg() keeps the listed parts of a shorthand that is not in the list', function () {
    const { style } = open('list-style: square inside; gap: 4px')
    assert.deepEqual([style.listStyleType, style.listStylePosition], ['square', 'inside'])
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
