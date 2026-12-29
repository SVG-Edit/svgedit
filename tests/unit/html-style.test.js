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

  it('sanitizeSvg() leaves no empty style behind', function () {
    assert.equal(open('position: absolute').hasAttribute('style'), false)
    assert.equal(open('').hasAttribute('style'), false)
  })
})
