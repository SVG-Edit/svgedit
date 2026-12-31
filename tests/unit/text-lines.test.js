import { describe, expect, it } from 'vitest'
import { NS } from '../../packages/svgcanvas/core/namespaces.js'
import {
  alignTextLines, getTextLines, getTextState, getTextValue, isTextState, setTextState, setTextValue
} from '../../packages/svgcanvas/core/text-lines.js'

const text = (content = '') => {
  const svg = document.createElementNS(NS.SVG, 'svg')
  svg.innerHTML = `<text x="40" y="60">${content}</text>`
  return svg.firstChild
}

describe('text lines', () => {
  it('keeps a single line as plain text', () => {
    const elem = text()
    setTextValue(elem, 'one')
    expect(elem.innerHTML).toBe('one')
    expect(getTextLines(elem)).toBeNull()
    expect(getTextValue(elem)).toBe('one')
  })

  it('puts each line in a tspan', () => {
    const elem = text()
    setTextValue(elem, 'one\r\ntwo')
    expect(elem.innerHTML).toBe('<tspan x="40">one</tspan><tspan x="40" dy="1.2em">two</tspan>')
    setTextValue(elem, 'one')
    expect(elem.innerHTML).toBe('one')
  })

  it.each(['a\n\n\nb', '\na', 'a\n', '\n', 'a\n\n', ' a \n b '])('gives back %j', (value) => {
    const elem = text()
    setTextValue(elem, value)
    expect(getTextValue(elem)).toBe(value)
  })

  it('finds lines with the attributes the editor adds when opening a file', () => {
    const elem = text('<tspan x="4" id="svg_1" style="pointer-events: inherit;">A</tspan><tspan x="4" dy="1.2em" id="svg_2" style="pointer-events:inherit">B</tspan>')
    expect(getTextValue(elem)).toBe('A\nB')
  })

  it('finds lines that start at 0', () => {
    const elem = text()
    elem.setAttribute('x', '0')
    setTextValue(elem, 'a\nb')
    expect(getTextLines(elem)).toHaveLength(2)
    expect(getTextValue(elem)).toBe('a\nb')
  })

  it('gives the room of empty lines to the next line', () => {
    const elem = text()
    setTextValue(elem, 'a\n\n\nb')
    expect([...elem.children].map(line => line.getAttribute('dy'))).toEqual([null, null, null, '3.6em'])
  })

  it.each([
    'H<tspan dy="3">2</tspan>O',
    '<tspan>A</tspan><tspan> + </tspan>',
    '<tspan x="4">A</tspan><tspan x="9" dy="1em">B</tspan>',
    '<tspan x="4" y="5">A</tspan><tspan x="4" y="9">B</tspan>',
    '<tspan x="4" fill="red">A</tspan><tspan x="4" dy="1em">B</tspan>',
    '<tspan x="4">A</tspan><tspan x="4" dy="1em" style="font-weight:bold">B</tspan>',
    '<tspan x="4">A</tspan> <tspan x="4" dy="1em">B</tspan>',
    '<tspan x="4">A</tspan><tspan x="4" dy="1em"><tspan>B</tspan></tspan>'
  ])('leaves other text alone: %s', (content) => {
    const elem = text(content)
    expect(getTextLines(elem)).toBeNull()
    expect(getTextValue(elem)).toBe(elem.textContent)
    alignTextLines(elem)
    expect(elem.innerHTML).toBe(text(content).innerHTML)
  })

  it.each([
    ['Plain <tspan font-weight="bold">bold</tspan> end', 'Plain bolder end', 'Plain <tspan font-weight="bold">bolder</tspan> end'],
    ['<tspan x="4" y="5">A</tspan><tspan x="4" y="9">B</tspan>', 'AB\nC', '<tspan x="4" y="5">A</tspan><tspan x="4" y="9">B C</tspan>'],
    ['<tspan x="4">A</tspan><tspan x="4" dy="9">B</tspan>', 'A', '<tspan x="4">A</tspan><tspan x="4" dy="9"></tspan>'],
    ['<tspan x="4">A</tspan><tspan x="4" dy="9">B</tspan>', '', '<tspan x="4"></tspan><tspan x="4" dy="9"></tspan>'],
    ['<title>Tip</title><tspan font-weight="bold"></tspan>', 'X', '<title>Tip</title><tspan font-weight="bold">X</tspan>'],
    ['\n  Hello\n  world\n', 'Hello\nworld', '<tspan x="40">Hello</tspan><tspan x="40" dy="1.2em">world</tspan>']
  ])('edits %j and brings it back', (content, value, expected) => {
    const elem = text(content)
    const state = getTextState(elem)
    setTextValue(elem, value)
    expect(elem.innerHTML).toBe(expected)
    const newState = getTextState(elem)
    setTextState(elem, state)
    expect(elem.innerHTML).toBe(content)
    setTextState(elem, newState)
    expect(elem.innerHTML).toBe(expected)
  })

  it.each([
    ['A\nBx\nC', '<tspan id="a" x="4">A</tspan><tspan id="b" x="4" dy="1.5em">Bx</tspan><tspan id="c" x="4" dy="2em">C</tspan>'],
    ['A\nB\nnew\nC', '<tspan id="a" x="4">A</tspan><tspan id="b" x="4" dy="1.5em">B</tspan><tspan x="4" dy="1.5em">new</tspan><tspan id="c" x="4" dy="2em">C</tspan>'],
    ['A\nC', '<tspan id="a" x="4">A</tspan><tspan id="c" x="4" dy="2em">C</tspan>'],
    ['B\nC', '<tspan id="b" x="4">B</tspan><tspan id="c" x="4" dy="2em">C</tspan>'],
    ['A\n\nC', '<tspan id="a" x="4">A</tspan><tspan id="b" x="4"></tspan><tspan id="c" x="4" dy="4em">C</tspan>']
  ])('keeps the ids and distances of lines when they become %j', (value, expected) => {
    const content = '<tspan id="a" x="4">A</tspan><tspan id="b" x="4" dy="1.5em">B</tspan><tspan id="c" x="4" dy="2em">C</tspan>'
    const elem = text(content)
    const state = getTextState(elem)
    const [a, b, c] = elem.children
    setTextValue(elem, value)
    expect(elem.innerHTML).toBe(expected)
    expect(isTextState(elem, state)).toBe(false)
    const newState = getTextState(elem)
    setTextState(elem, state)
    expect(elem.innerHTML).toBe(content)
    expect([...elem.children]).toEqual([a, b, c])
    expect(isTextState(elem, state)).toBe(true)
    setTextState(elem, newState)
    expect(elem.innerHTML).toBe(expected)
  })

  it('makes lines of the line breaks that the style keeps', () => {
    const elem = text('Hello\n world')
    const drawing = elem.ownerSVGElement
    document.body.append(drawing)
    try {
      elem.style.whiteSpace = 'pre'
      expect(getTextValue(elem)).toBe('Hello\n world')
      const state = getTextState(elem)
      setTextValue(elem, 'Hello\n world!')
      expect(elem.innerHTML).toBe('<tspan x="40">Hello</tspan><tspan x="40" dy="1.2em"> world!</tspan>')
      setTextState(elem, state)
      expect(elem.innerHTML).toBe('Hello\n world')
      elem.setAttributeNS(NS.XML, 'xml:space', 'preserve')
      expect(getTextValue(elem)).toBe('Hello  world')
    } finally {
      drawing.remove()
    }
  })

  it('moves the lines along with the text', () => {
    const elem = text()
    setTextValue(elem, 'a\n\nb')
    elem.setAttribute('x', '7')
    alignTextLines(elem)
    expect([...elem.children].map(line => line.getAttribute('x'))).toEqual(['7', '7', '7'])
  })
})

it('keeps metadata nodes and their IDs when splitting and rejoining a line', () => {
  const elem = text('<title id="name">Destination</title><desc>Platform 2</desc>Next train')
  const [title, desc] = elem.children
  const plain = getTextState(elem)
  setTextValue(elem, 'Next\ntrain')
  expect(getTextValue(elem)).toBe('Next\ntrain')
  const split = getTextState(elem)
  elem.setAttribute('x', '90')
  alignTextLines(elem)
  expect(getTextLines(elem).map(line => line.getAttribute('x'))).toEqual(['90', '90'])
  setTextState(elem, plain)
  expect(getTextValue(elem)).toBe('Next train')
  expect([...elem.children]).toEqual([title, desc])
  setTextState(elem, split)
  expect(getTextValue(elem)).toBe('Next\ntrain')
  expect(elem.firstElementChild).toBe(title)
  expect(title.nextElementSibling).toBe(desc)
})

it('restores the raw line break and accessible label after editing preformatted text', () => {
  const elem = text('<title>Route</title><desc>Outbound</desc>Hello\nworld')
  const [title, desc] = elem.children
  const drawing = elem.ownerSVGElement
  document.body.append(drawing)
  try {
    elem.style.whiteSpace = 'pre-line'
    expect(getTextValue(elem)).toBe('Hello\nworld')
    const before = getTextState(elem)
    setTextValue(elem, 'Hello\nworld!')
    setTextState(elem, before)
    expect(elem.lastChild.data).toBe('Hello\nworld')
    expect(elem.firstElementChild).toBe(title)
    expect(title.nextElementSibling).toBe(desc)
  } finally {
    drawing.remove()
  }
})
