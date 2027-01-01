import { afterEach, describe, expect, it } from 'vitest'
import '../../src/editor/components/seDropdown.js'
import '../../src/editor/components/seInput.js'

const press = (input, key, options = {}) => input.dispatchEvent(
  new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
)
const nativeChange = input => input.dispatchEvent(new Event('change', { bubbles: true }))

afterEach(() => {
  document.body.textContent = ''
})

describe('native field commits', () => {
  it('notifies dropdown listeners on the native change after a text edit', () => {
    const dropdown = document.body.appendChild(document.createElement('se-dropdown'))
    dropdown.value = '25'
    const input = dropdown.shadowRoot.getElementById('input').shadowRoot.getElementById('input')
    const values = []
    dropdown.addEventListener('change', event => values.push(event.detail.value))

    input.value = '35'
    nativeChange(input)
    input.value = '45'
    expect(press(input, 'Enter', { isComposing: false, keyCode: 229 })).toBe(true)
    expect(values).toEqual(['35'])
    press(input, 'Enter')
    nativeChange(input)
    press(input, 'ArrowUp')
    nativeChange(input)

    expect(values).toEqual(['35', '45', '46'])
  })

  it('commits a text field on Enter without a duplicate later change', () => {
    const field = document.createElement('se-input')
    field.setAttribute('commit', '')
    field.setAttribute('value', 'original')
    document.body.append(field)
    const input = field.shadowRoot.querySelector('input')
    const values = []
    field.addEventListener('change', () => values.push(field.value))

    input.value = 'edited'
    expect(press(input, 'Enter', { isComposing: true })).toBe(true)
    expect(press(input, 'Enter', { isComposing: false, keyCode: 229 })).toBe(true)
    expect(values).toEqual([])
    press(input, 'Enter')
    expect(values).toEqual(['edited'])
    nativeChange(input)
    expect(values).toEqual(['edited'])

    field.value = 'programmatic'
    press(input, 'Enter')
    expect(values).toEqual(['edited'])
    input.value = 'blurred'
    nativeChange(input)
    expect(values).toEqual(['edited', 'blurred'])
  })
})
