import { describe, expect, it } from 'vitest'
import { copyElem } from '../../packages/svgcanvas/core/copy-elem.js'
import dataStorage from '../../packages/svgcanvas/core/dataStorage.js'

const NS_SVG = 'http://www.w3.org/2000/svg'

const buildIdGenerator = () => {
  let next = 0
  return () => `svg_${++next}`
}

describe('copyElem', () => {
  it('clones elements and assigns new ids', () => {
    const getNextId = buildIdGenerator()
    const group = document.createElementNS(NS_SVG, 'g')
    group.id = 'old_group'
    group.setAttribute('fill', 'red')
    const rect = document.createElementNS(NS_SVG, 'rect')
    rect.id = 'old_rect'
    group.append(rect)

    const cloned = copyElem(group, getNextId)

    expect(cloned.id).toBe('svg_1')
    expect(cloned.getAttribute('fill')).toBe('red')
    expect(cloned.querySelector('rect')?.id).toBe('svg_2')
  })

  it('keeps HTML label targets local to a copy and leaves external targets alone', () => {
    const note = document.createElementNS(NS_SVG, 'foreignObject')
    note.innerHTML = '<div><label for="field">Name</label><input id="field"><label for="other">Other</label></div>'
    const copy = copyElem(note, buildIdGenerator())
    expect(copy.firstElementChild.localName).toBe('div')
    const input = copy.querySelector('input')
    expect(input.id).not.toBe('field')
    expect([...copy.querySelectorAll('label')].map(label => label.htmlFor)).toEqual([input.id, 'other'])
    expect(note.querySelector('label').htmlFor).toBe('field')
  })

  it('copies live edits without changing the original markup or copying passwords', () => {
    const note = document.createElementNS(NS_SVG, 'foreignObject')
    note.innerHTML = `<div><input value="Ada"><input type="checkbox" checked><input type="password">
      <textarea>draft</textarea><select multiple><option selected>A</option><option>B</option></select></div>`
    const [name, agree, password] = note.querySelectorAll('input')
    name.value = 'Grace'
    agree.checked = false
    password.value = 'private'
    note.querySelector('textarea').value = 'edited'
    note.querySelector('select').value = 'B'
    const markup = note.innerHTML

    const copy = copyElem(note, buildIdGenerator())
    const [copiedName, copiedAgree, copiedPassword] = copy.querySelectorAll('input')
    expect(copiedName.value).toBe('Grace')
    expect(copiedAgree.checked).toBe(false)
    expect(copiedPassword.value).toBe('')
    expect(copy.querySelector('textarea').value).toBe('edited')
    expect([...copy.querySelector('select').selectedOptions].map(option => option.value)).toEqual(['B'])
    expect(note.innerHTML).toBe(markup)
  })

  it('preserves mixed content order', () => {
    const getNextId = buildIdGenerator()
    const text = document.createElementNS(NS_SVG, 'text')
    text.append(document.createTextNode('hello '))
    const tspan = document.createElementNS(NS_SVG, 'tspan')
    tspan.append(document.createTextNode('world'))
    text.append(tspan)
    text.append(document.createTextNode('!'))

    const cloned = copyElem(text, getNextId)

    expect(cloned.childNodes[0].nodeType).toBe(Node.TEXT_NODE)
    expect(cloned.childNodes[0].nodeValue).toBe('hello ')
    expect(cloned.childNodes[1].nodeName.toLowerCase()).toBe('tspan')
    expect(cloned.childNodes[2].nodeType).toBe(Node.TEXT_NODE)
    expect(cloned.childNodes[2].nodeValue).toBe('!')
    expect(cloned.textContent).toBe('hello world!')
  })

  it('copies gsvg dataStorage to the cloned element', () => {
    const getNextId = buildIdGenerator()
    const group = document.createElementNS(NS_SVG, 'g')
    const innerSvg = document.createElementNS(NS_SVG, 'svg')
    innerSvg.append(document.createElementNS(NS_SVG, 'rect'))
    group.append(innerSvg)
    dataStorage.put(group, 'gsvg', innerSvg)

    const cloned = copyElem(group, getNextId)
    const clonedSvg = cloned.firstElementChild

    expect(dataStorage.has(cloned, 'gsvg')).toBe(true)
    expect(dataStorage.get(cloned, 'gsvg')).toBe(clonedSvg)
    expect(dataStorage.get(cloned, 'gsvg')).not.toBe(innerSvg)
  })

  it('copies symbol/ref dataStorage to the cloned element', () => {
    const getNextId = buildIdGenerator()
    const symbol = document.createElementNS(NS_SVG, 'symbol')
    symbol.id = 'sym1'
    const use = document.createElementNS(NS_SVG, 'use')
    use.setAttribute('href', '#sym1')
    dataStorage.put(use, 'ref', symbol)
    dataStorage.put(use, 'symbol', symbol)

    const cloned = copyElem(use, getNextId)

    expect(dataStorage.get(cloned, 'ref')).toBe(symbol)
    expect(dataStorage.get(cloned, 'symbol')).toBe(symbol)
  })

  it('keeps navigation inside a copied group without redirecting links to literal IDs outside', () => {
    const root = document.createElementNS(NS_SVG, 'svg')
    root.innerHTML = `<circle id="%73top"/><g>
      <a href="#%73top"/><a href="#caf%C3%A9"/><a href="#%FF"/>
      <rect id="stop"/><circle id="café"/>
    </g>`
    const group = root.querySelector('g')
    const xlink = 'http://www.w3.org/1999/xlink'
    group.querySelector('a').setAttributeNS(xlink, 'xlink:href', '#stop')
    const original = group.outerHTML
    const copy = copyElem(group, buildIdGenerator())
    const [literal, encoded, invalid] = copy.querySelectorAll('a')
    expect(literal.getAttribute('href')).toBe('#%73top')
    expect(literal.getAttributeNS(xlink, 'href')).toBe('#' + copy.querySelector('rect').id)
    expect(encoded.getAttribute('href')).toBe('#' + copy.querySelector('circle').id)
    expect(invalid.getAttribute('href')).toBe('#%FF')
    expect(group.outerHTML).toBe(original)
  })

  it('distinguishes modern and XLink selectors when reconnecting a copied link', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    group.innerHTML = `<style>@namespace xlink url(http://www.w3.org/1999/xlink);
      a[xlink|href="#target"] { fill: red } a[href="#target"] { stroke: blue }</style>
      <a/><circle id="target"/>`
    group.querySelector('a').setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#target')
    const copy = copyElem(group, buildIdGenerator())
    const id = copy.querySelector('circle').id
    expect(copy.querySelector('style').textContent).toContain(`a[xlink|href="#${id}"]`)
    expect(copy.querySelector('style').textContent).toContain('a[href="#target"]')
  })

  it('keeps a selector matching both an unchanged anchor and a remapped instance', () => {
    const root = document.createElementNS(NS_SVG, 'svg')
    root.innerHTML = `<circle id="%73top"/><g>
      <style>[href="#%73top"] { fill: red }</style>
      <a href="#%73top"/><use href="#%73top"/><rect id="stop"/>
    </g>`
    const copy = copyElem(root.querySelector('g'), buildIdGenerator())
    const selector = copy.querySelector('style').textContent.split('{')[0].trim()
    expect(copy.querySelector('a').getAttribute('href')).toBe('#%73top')
    expect(copy.querySelector('use').getAttribute('href')).toBe('#' + copy.querySelector('rect').id)
    expect([...copy.querySelectorAll(selector)]).toEqual([...copy.querySelectorAll('a,use')])
  })

  it('reconnects a style inside copied HTML to its own field', () => {
    const note = document.createElementNS(NS_SVG, 'foreignObject')
    note.innerHTML = '<div><style>#field { color: red }</style><input id="field"/></div>'
    const copy = copyElem(note, buildIdGenerator())
    expect(copy.querySelector('style').textContent).toBe('#' + copy.querySelector('input').id + ' { color: red }')
  })

  it('resolves forward links and cached targets within the copy', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    group.innerHTML = `<use/><text><textPath href="#%63urve">Hello</textPath></text>
      <defs><symbol id="tile"/><path id="curve" d="M0 0H100"/></defs>`
    const use = group.querySelector('use')
    const xlink = 'http://www.w3.org/1999/xlink'
    use.setAttributeNS(xlink, 'xlink:href', '#tile')
    const symbol = group.querySelector('symbol')
    dataStorage.put(use, 'ref', symbol)
    dataStorage.put(use, 'symbol', symbol)

    const copy = copyElem(group, buildIdGenerator())
    const instance = copy.querySelector('use')
    const target = copy.querySelector('symbol')
    expect(instance.getAttributeNS(xlink, 'href')).toBe('#' + target.id)
    expect(dataStorage.get(instance, 'ref')).toBe(target)
    expect(dataStorage.get(instance, 'symbol')).toBe(target)
    expect(copy.querySelector('textPath').getAttribute('href')).toBe('#' + copy.querySelector('path').id)
    expect(use.getAttributeNS(xlink, 'href')).toBe('#tile')
    expect(dataStorage.get(use, 'ref')).toBe(symbol)
  })

  it('updates both spellings of a link and drops a stale symbol for an ordinary shape', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    group.innerHTML = '<rect id="shape"/><use href="#shape"/>'
    const use = group.querySelector('use')
    const xlink = 'http://www.w3.org/1999/xlink'
    use.setAttributeNS(xlink, 'xlink:href', '#shape')
    dataStorage.put(use, 'symbol', document.createElementNS(NS_SVG, 'symbol'))

    const copy = copyElem(group, buildIdGenerator())
    const instance = copy.querySelector('use')
    const rect = copy.querySelector('rect')
    expect(instance.getAttribute('href')).toBe('#' + rect.id)
    expect(instance.getAttributeNS(xlink, 'href')).toBe('#' + rect.id)
    expect(dataStorage.get(instance, 'ref')).toBe(rect)
    expect(dataStorage.has(instance, 'symbol')).toBe(false)
  })

  it('resolves UTF-8 fragments without overriding an exact ID or an external link', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    group.innerHTML = `<path id="曲"/><text><textPath href="#%E6%9B%B2">Hi</textPath></text>
      <use href="other.svg#%E6%9B%B2"/><use href="#%E6%9B"/>`
    const copy = copyElem(group, buildIdGenerator())
    expect(copy.querySelector('textPath').getAttribute('href')).toBe('#' + copy.querySelector('path').id)
    expect(copy.querySelector('use').getAttribute('href')).toBe('other.svg#%E6%9B%B2')
    expect(copy.lastElementChild.getAttribute('href')).toBe('#%E6%9B')

    const literal = document.createElementNS(NS_SVG, 'path')
    literal.id = '%E6%9B%B2'
    group.append(literal)
    const both = copyElem(group, buildIdGenerator())
    expect(both.querySelector('textPath').getAttribute('href')).toBe('#' + both.lastElementChild.id)
  })

  it('reconnects local paint and effects without rewriting labels or shared URLs', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    group.innerHTML = `<path fill="url( '#ink(1)' ) red" clip-path="url(#shared)"
        marker-start="url(#tip)" marker-end="url(#tip)" aria-label="url(#tip)"/>
      <defs><linearGradient id="ink(1)" href="#base"/><linearGradient id="base"/>
        <filter id="blur"/><mask id="fade"/><marker id="tip"/></defs>`
    const style = 'filter: url("#blur"); mask: url(#fade); stroke: url(other.svg#tip); /* url(#tip) */'
    group.querySelector('path').setAttribute('style', style)

    const copy = copyElem(group, buildIdGenerator())
    const path = copy.querySelector('path')
    const [paint, base] = copy.querySelectorAll('linearGradient')
    expect(path.getAttribute('fill')).toBe(`url( '#${paint.id}' ) red`)
    expect(paint.getAttribute('href')).toBe('#' + base.id)
    for (const attr of ['marker-start', 'marker-end']) {
      expect(path.getAttribute(attr)).toBe(`url(#${copy.querySelector('marker').id})`)
    }
    expect(path.getAttribute('style')).toBe(style.replace('blur', copy.querySelector('filter').id).replace('fade', copy.querySelector('mask').id))
    expect(path.getAttribute('clip-path')).toBe('url(#shared)')
    expect(path.getAttribute('aria-label')).toBe('url(#tip)')
    expect(group.querySelector('path').getAttribute('style')).toBe(style)
  })

  it('reconnects local paint URLs in copied style sheets without rewriting shared URLs', () => {
    const group = document.createElementNS(NS_SVG, 'g')
    const css = '#shape { fill: url("#ink(1)") red; stroke: url(#shared); /* url(#ink(1)) */ }'
    group.innerHTML = `<style>${css}</style><rect id="shape" width="40" height="20"/>
      <defs><linearGradient id="ink(1)"/></defs>`
    const copy = copyElem(group, buildIdGenerator())
    const shapeId = copy.querySelector('rect').id
    const gradientId = copy.querySelector('linearGradient').id
    expect(copy.querySelector('style').textContent).toBe(
      `#${shapeId}:where(#${copy.id}, #${copy.id} *) { fill: url("#${gradientId}") red; stroke: url(#shared); /* url(#ink(1)) */ }`
    )
    expect(group.querySelector('style').textContent).toBe(css)
  })

  it('limits remapped stylesheet paint to the copied subtree', () => {
    const svg = document.createElementNS(NS_SVG, 'svg')
    svg.innerHTML = `<g id="original"><style>.tile, g > rect { fill: url(#paint) }</style>
      <rect class="tile"/><defs><linearGradient id="paint"/></defs></g>
      <rect class="tile"/>`
    const original = svg.querySelector('g')
    const copy = copyElem(original, buildIdGenerator())
    svg.append(copy)
    const css = copy.querySelector('style').textContent
    const selector = css.split('{')[0].trim()
    expect([...svg.querySelectorAll(selector)]).toEqual([copy.querySelector('rect')])
    expect(css).toContain('url(#' + copy.querySelector('linearGradient').id + ')')
    expect(original.querySelector('style').textContent).toBe('.tile, g > rect { fill: url(#paint) }')
  })

  it('keeps cloned scopes local through another copy', () => {
    const svg = document.createElementNS(NS_SVG, 'svg')
    svg.innerHTML = `<g id="original"><style>.tile { fill: url(#paint) }</style>
      <rect class="tile"/><defs><linearGradient id="paint"/></defs></g>`
    const getNextId = buildIdGenerator()
    const first = copyElem(svg.querySelector('g'), getNextId)
    svg.append(first)
    const second = copyElem(first, getNextId)
    svg.append(second)
    for (const copy of [first, second]) {
      const css = copy.querySelector('style').textContent
      expect([...svg.querySelectorAll(css.split('{')[0])]).toEqual([copy.querySelector('rect')])
      expect(css).toContain('url(#' + copy.querySelector('linearGradient').id + ')')
    }
  })

  it('prevents default click behaviour on cloned images', () => {
    const getNextId = buildIdGenerator()
    const image = document.createElementNS(NS_SVG, 'image')

    const cloned = copyElem(image, getNextId)
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true })
    cloned.dispatchEvent(evt)

    expect(evt.defaultPrevented).toBe(true)
  })
})
