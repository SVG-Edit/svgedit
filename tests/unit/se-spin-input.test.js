import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const nextFrame = () => new Promise(resolve => setTimeout(resolve, 0))

describe('se-spin-input', () => {
  beforeAll(async () => {
    globalThis.svgEditor = {
      configObj: {
        curConfig: {
          imgPath: ''
        }
      }
    }
    await import('../../src/editor/components/seSpinInput.js')
  })

  beforeEach(() => {
    document.body.textContent = ''
  })

  const createSpinInput = async (attrs = {}) => {
    const spin = document.createElement('se-spin-input')
    Object.entries(attrs).forEach(([name, value]) => {
      spin.setAttribute(name, value)
    })
    document.body.append(spin)
    await nextFrame()
    await nextFrame()
    return spin
  }

  const getTextInput = spin => {
    return spin.shadowRoot
      .querySelector('elix-number-spin-box')
      .shadowRoot
      .getElementById('input')
  }

  it('selects the current value on focus', async () => {
    const spin = await createSpinInput({ value: '123' })
    const input = getTextInput(spin)
    const select = vi.spyOn(input, 'select')

    input.dispatchEvent(new FocusEvent('focus'))

    expect(select).toHaveBeenCalledOnce()
  })

  it('commits typed values only on Enter', async () => {
    const spin = await createSpinInput({ value: '10', min: '0', max: '100' })
    const input = getTextInput(spin)
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.dispatchEvent(new FocusEvent('focus'))
    input.value = '25'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))

    expect(changes).toEqual([])

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    expect(changes).toEqual(['25'])
    expect(spin.value).toBe('25')
  })

  it('reverts invalid typed values on blur', async () => {
    const spin = await createSpinInput({ value: '10', min: '0', max: '100' })
    const input = getTextInput(spin)
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.dispatchEvent(new FocusEvent('focus'))
    input.value = 'abc'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    input.dispatchEvent(new FocusEvent('blur'))

    expect(changes).toEqual([])
    expect(spin.value).toBe('10')
  })

  it('propagates spin button changes immediately', async () => {
    const spin = await createSpinInput({ value: '10', min: '0', max: '100', step: '5' })
    const elixInput = spin.shadowRoot.querySelector('elix-number-spin-box')
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    elixInput.value = '15'
    elixInput.dispatchEvent(new CustomEvent('change', { bubbles: true }))

    expect(changes).toEqual(['15'])
    expect(spin.value).toBe('15')
  })

  it('propagates a spin button change after manual editing has started', async () => {
    const spin = await createSpinInput({ value: '10', min: '0', max: '100', step: '5' })
    const elixInput = spin.shadowRoot.querySelector('elix-number-spin-box')
    const input = getTextInput(spin)
    const upButton = elixInput.shadowRoot.getElementById('upButton')
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.dispatchEvent(new FocusEvent('focus'))
    input.value = '12'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))

    // Let the wrapper observe the button press, but keep this unit test
    // independent from the internal stepping implementation.
    elixInput.shadowRoot.addEventListener('mousedown', (e) => {
      e.stopImmediatePropagation()
    }, { capture: true, once: true })
    upButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    elixInput.value = '17'
    elixInput.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { stepped: true } }))

    expect(changes).toEqual(['17'])
    expect(spin.value).toBe('17')
  })

  it('keeps manual edit handlers when the spin box replaces its internal input', async () => {
    const spin = await createSpinInput({ value: '10', min: '0', max: '100' })
    const input = getTextInput(spin)
    const replacement = input.cloneNode()
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))
    input.replaceWith(replacement)

    replacement.dispatchEvent(new FocusEvent('focus'))
    replacement.value = '25'
    replacement.dispatchEvent(new InputEvent('input', { bubbles: true }))
    replacement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    expect(changes).toEqual(['25'])
    expect(spin.value).toBe('25')
  })
  it.each([
    ['12.5', '5', '17.5'],
    ['0.15', '0.1', '0.25'],
    ['0.2', '0.1', '0.3'],
    ['1e-3', '1', '1.001']
  ])('preserves the fractional part of %s when stepping by %s', async (value, step, expected) => {
    const spin = await createSpinInput({ value, step, min: '0' })
    const box = spin.shadowRoot.querySelector('elix-number-spin-box')
    box.stepUp()
    expect(spin.value).toBe(expected)
    box.stepDown()
    expect(Number(spin.value)).toBe(Number(value))
  })

  it('steps with native arrow keys and respects bounds', async () => {
    const spin = await createSpinInput({ value: '9.5', min: '0', max: '10', step: '0.5' })
    const input = getTextInput(spin)
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))

    expect(changes).toEqual(['10', '9.5'])
  })

  it.each([['2.5cm', '3cm'], ['25%', '25.5%'], ['1e1mm', '10.5mm'], ['4Q', '4.5Q'], ['4q', '4.5q']])(
    'keeps the unit when stepping %s by keyboard and button',
    async (initial, stepped) => {
      const spin = await createSpinInput({ value: initial, step: '0.5' })
      const input = getTextInput(spin)
      const changes = []
      spin.addEventListener('change', () => changes.push(spin.value))

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
      input.getRootNode().getElementById('downButton').click()

      expect(changes).toEqual([stepped, initial === '1e1mm' ? '10mm' : initial])
    }
  )

  it('commits a stepped percentage as a number in a percentage field', async () => {
    const spin = await createSpinInput({ value: '25', step: '5', percentage: '' })
    const input = getTextInput(spin)
    input.value = '25%'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))

    expect(changes).toEqual(['30'])
  })

  it('rejects a full step past either bound without snapping to the bound', async () => {
    const spin = await createSpinInput({ value: '97%', min: '0', max: '100', step: '5', percentage: '' })
    const spinBox = spin.shadowRoot.querySelector('elix-number-spin-box')
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    // Test the stepping contract directly. The browser tests cover typing,
    // ArrowUp and committing the pending percentage when focus leaves.
    spinBox.stepUp()
    expect(spinBox.value).toBe('97%')
    expect(changes).toEqual([])

    spin.value = '3'
    spinBox.stepDown()
    expect(spinBox.value).toBe('3')
    expect(changes).toEqual([])

    spin.value = '95'
    spinBox.stepUp()
    expect(spinBox.value).toBe('100')
    expect(changes).toEqual(['100'])
  })

  it.each([
    [{ 'data-attr': 'cx' }, '-1'],
    [{ 'data-attr': 'x2' }, '-1'],
    [{ 'data-attr': 'x', min: '0' }, '0'],
    [{ 'data-attr': 'width', value: '1' }, '1']
  ])('respects the lower bound for %o', async (attrs, expected) => {
    const spin = await createSpinInput({ value: '0', ...attrs })
    spin.shadowRoot.querySelector('elix-number-spin-box').stepDown()
    expect(spin.value).toBe(expected)
  })

  it('accepts SVG length units on commit', async () => {
    const spin = await createSpinInput({ value: '10', min: '0' })
    const input = getTextInput(spin)
    const changes = []
    spin.addEventListener('change', () => changes.push(spin.value))

    input.value = '5cm'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    input.value = '0rem'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    expect(changes).toEqual(['5cm', '0rem'])
  })
})
