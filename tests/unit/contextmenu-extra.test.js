import { describe, expect, it, beforeEach } from 'vitest'

import {
  add,
  appendCommand,
  getCustomHandler,
  hasCustomHandler,
  injectExtendedContextMenuItemsIntoDom,
  resetCustomMenus
} from '../../src/editor/contextmenu.js'

describe('contextmenu helpers', () => {
  beforeEach(() => {
    document.body.replaceChildren()
    resetCustomMenus()
  })

  it('validates menu entries and prevents duplicates', () => {
    expect(() => add(null)).toThrow(/must be defined/)
    add({ id: 'foo', label: 'Foo', action: () => 'ok' })
    expect(hasCustomHandler('foo')).toBe(true)
    expect(getCustomHandler('foo')()).toBe('ok')
    expect(() =>
      add({ id: 'foo', label: 'Again', action: () => {} })
    ).toThrow(/already exists/)
  })

  it('rejects duplicate commands without changing a built-in action', () => {
    const host = document.createElement('div')
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<ul id="cmenu_canvas"><li><a href="#copy">Copy</a></li></ul>'
    expect(() => appendCommand(host, { id: 'copy', label: 'Other', action () {} })).toThrow(/already exists/)
    expect(root.querySelectorAll('a')).toHaveLength(1)
    expect(root.querySelector('a').textContent).toBe('Copy')
  })

  it('adds real links to the editor menu only once and treats labels as text', () => {
    const host = document.createElement('se-cmenu_canvas-dialog')
    host.id = 'se-cmenu_canvas'
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<ul id="cmenu_canvas"><li><a href="#copy">Copy</a></li></ul>'
    add({ id: 'alpha', label: '<Alpha>', action: () => {}, shortcut: 'Ctrl+A' })
    add({ id: 'beta', label: 'Beta', action: () => {} })

    injectExtendedContextMenuItemsIntoDom()
    injectExtendedContextMenuItemsIntoDom()
    expect(root.querySelectorAll('li.separator')).toHaveLength(1)
    const links = root.querySelectorAll('li > a')
    expect(links).toHaveLength(3)
    expect(links[1].getAttribute('href')).toBe('#alpha')
    expect(links[1].firstChild.textContent).toBe('<Alpha>')
    expect(links[1].querySelector('.shortcut').textContent).toBe('Ctrl+A')
    expect(links[2].textContent).toBe('Beta')
  })
})
