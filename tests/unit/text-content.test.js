import { describe, expect, it, vi } from 'vitest'
import { isFontToggleOverridden, getVisibleText, setVisibleText } from '../../packages/svgcanvas/core/text-content.js'

const parse = (content, attributes = '') => {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg"><text${attributes}>${content}</text></svg>`
  return new DOMParser().parseFromString(xml, 'image/svg+xml').querySelector('text')
}
const lines = '<tspan x="0">First</tspan><tspan x="0" dy="1.2em">Second</tspan>'
const indented = '\n  <tspan x="0">First</tspan>\n  <tspan x="0" dy="1.2em">Second</tspan>\n'

describe('text-content', () => {
  it('retains the original font toggle API', () => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    // Detached SVG elements do not consistently resolve inline font styles in jsdom.
    const computed = vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ fontWeight: '700' })
    try {
      expect(isFontToggleOverridden(text, 'font-weight', 'normal')).toBe(true)
      expect(isFontToggleOverridden(text, 'font-weight', 'bold')).toBe(false)
      expect(isFontToggleOverridden(text, 'font-size', '20')).toBe(false)
    } finally {
      computed.mockRestore()
    }
  })

  it.each([
    ['Hello', 'Hello'],
    ['a  b ', 'a  b '],
    ['\n    Hello\n    world\n  ', 'Hello world'],
    [lines, 'FirstSecond'],
    [indented, 'First Second'],
    ['<title>Tip</title>Hello', 'Hello']
  ])('reads %j like it is drawn', (content, text) => {
    expect(getVisibleText(parse(content))).toBe(text)
  })

  it.each([
    ['🤗', '🔗'], // Same trailing UTF-16 unit
    ['👨‍💻', '👩‍💻'],
    ['e\u0301', 'a\u0301'],
    ['🇫🇷', '🇧🇷'],
    ['👩🏽', '👨🏽']
  ])('keeps the whole replacement for A%s in one node', (before, after) => {
    const elem = parse(`A<tspan fill="red">${before} end</tspan>`)
    setVisibleText(elem, after + ' end')
    expect(elem.firstChild.data).toBe(after)
    expect(elem.lastChild.textContent).toBe(' end')
  })

  it('leaves an unchanged emoji with its own formatting', () => {
    const elem = parse('A<tspan fill="red">🤗 end</tspan>')
    setVisibleText(elem, '🔗🤗 end')
    expect(elem.firstChild.data).toBe('🔗')
    expect(elem.lastChild.textContent).toBe('🤗 end')
  })

  it('keeps every space when the text asks for it', () => {
    expect(getVisibleText(parse('a\n  b', ' xml:space="preserve"'))).toBe('a   b')
  })

  it.each([
    ['adds to the first line', lines, 'First!Second', ['First!', 'Second']],
    ['adds to the second line', lines, 'FirstSeconds', ['First', 'Seconds']],
    ['adds to an indented line', indented, 'First Seconds', ['First', 'Seconds']],
    ['adds at the start of an indented line', indented, 'First My Second', ['First', 'My Second'], 9],
    ['adds a space at the end of an indented line', indented, 'First  Second', ['First ', 'Second'], 6],
    ['adds a space at the start of an indented line', indented, 'First  Second', ['First', ' Second'], 7],
    ['deletes across lines', lines, 'Fond', ['F', 'ond']],
    ['replaces across lines', lines, 'FiXond', ['FiX', 'ond']],
    ['empties a line', lines, 'First', ['First', '']],
    ['empties the text', indented, '', ['', '']]
  ])('%s', (_, content, text, expected, caret) => {
    const elem = parse(content)
    setVisibleText(elem, text, caret)
    expect([...elem.querySelectorAll('tspan')].map(({ textContent }) => textContent)).toEqual(expected)
    expect(getVisibleText(elem)).toBe(text)
    expect(elem.querySelectorAll('tspan')[1].getAttribute('dy')).toBe('1.2em')
  })

  it('adds after the last space when the text keeps it', () => {
    const elem = parse(indented, ' xml:space="preserve"')
    const text = `${getVisibleText(elem)}X`
    setVisibleText(elem, text, text.length)
    expect(getVisibleText(elem)).toBe(text)
    expect(elem.lastChild.data).toBe('\nX')
  })

  it('types into a line again after emptying it', () => {
    const elem = parse(lines)
    setVisibleText(elem, 'First')
    setVisibleText(elem, 'FirstX')
    expect(elem.lastElementChild.textContent).toBe('X')
  })

  it('reads back exactly what was typed next to line breaks', () => {
    for (const content of ['\n  Hello <tspan>big\n  </tspan>\n  world\n', indented, `\t${lines}\n`]) {
      const elem = parse(content)
      const typed = []
      for (let i = 0; i <= getVisibleText(elem).length; i += 2) {
        const text = getVisibleText(elem)
        const next = `${text.slice(0, i)} ${text.slice(i)}`
        setVisibleText(elem, next)
        typed.push([getVisibleText(elem), next])
      }
      typed.forEach(([actual, expected]) => expect(actual).toBe(expected))
    }
  })
})
