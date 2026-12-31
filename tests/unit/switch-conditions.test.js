import { strict as assert } from 'node:assert'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import * as sanitize from '../../packages/svgcanvas/core/sanitize.js'

describe('conditions of a switch', function () {
  const names = [
    'a', 'circle', 'ellipse', 'foreignObject', 'g', 'image', 'line', 'path', 'polygon', 'polyline', 'rect', 'svg',
    'switch', 'text', 'use'
  ]

  it('sanitizeSvg() keeps them on every element that a switch can choose', function () {
    for (const name of names) {
      const { documentElement } = new DOMParser().parseFromString(
        `<svg xmlns="${NS.SVG}"><switch><${name} href="#art" requiredExtensions="http://example.com/" systemLanguage="de, fr"/>` +
        '</switch></svg>', 'image/svg+xml')
      sanitize.sanitizeSvg(documentElement)
      const elem = documentElement.firstElementChild.firstElementChild
      assert.equal(elem.getAttribute('requiredExtensions'), 'http://example.com/', name)
      assert.equal(elem.getAttribute('systemLanguage'), 'de, fr', name)
    }
  })
})
