import { isMac } from '@svgedit/svgcanvas/common/browser'

// With Shift these keys give another character, and not the same one on every keyboard
const keysByCode = { BracketLeft: '[', BracketRight: ']' }

/**
 * @param {string[]} modifiers - Such as `shift` and `ctrl`, in any order
 * @param {string} key
 * @returns {string}
 */
const join = (modifiers, key) => [...modifiers.sort(), key].join('+')

/**
 * Writes a shortcut in a fixed form, so that two of them can be compared.
 * @param {string} shortcut - Such as `Ctrl+Shift+L`
 * @returns {string}
 */
export const normalizeShortcut = shortcut => {
  const parts = shortcut.toLowerCase().split('+')
  const key = parts.pop()
  // Command takes the place of Ctrl on a Mac
  return join(parts.map(name => name === 'ctrl' && isMac() ? 'meta' : name), key)
}

/**
 * @param {KeyboardEvent} evt
 * @returns {string} The pressed keys in the same form as `normalizeShortcut`
 */
export const getPressedShortcut = evt => {
  const modifiers = ['alt', 'ctrl', 'meta', 'shift'].filter(name => evt[name + 'Key'])
  // The same physical key can produce + or = on other layouts.
  const bracket = evt.shiftKey ? keysByCode[evt.code] : undefined
  return join(modifiers, bracket ?? evt.key.toLowerCase())
}
