/**
 * Adds context menu functionality.
 * @module contextmenu
 * @license Apache-2.0
 * @author Adam Bender
 */

let contextMenuExtensions = {}

/**
 * Signature depends on what the user adds; in the case of our uses with
 * SVGEditor, no parameters are passed nor anything expected for a return.
 * @callback module:contextmenu.MenuItemAction
 * @param {...args} args
 * @returns {any}
*/

/**
* @typedef {PlainObject} module:contextmenu.MenuItem
* @property {string} id
* @property {string} label
* @property {string} [shortcut] Display text for the shortcut
* @property {module:contextmenu.MenuItemAction} action
*/

/**
* @param {module:contextmenu.MenuItem} menuItem
* @returns {boolean}
*/
const menuItemIsValid = function (menuItem) {
  return menuItem && menuItem.id && menuItem.label && menuItem.action && typeof menuItem.action === 'function'
}

/**
* @function module:contextmenu.add
* @param {module:contextmenu.MenuItem} menuItem
* @throws {Error|TypeError}
* @returns {void}
*/
export const add = function (menuItem) {
  validateItem(menuItem)
  if (menuItem.id in contextMenuExtensions) {
    throw new Error('Cannot add extension "' + menuItem.id + '", an extension by that name already exists"')
  }
  contextMenuExtensions[menuItem.id] = menuItem
}

const validateItem = menuItem => {
  if (!menuItemIsValid(menuItem)) {
    throw new TypeError(
      'Menu items must be defined and have at least properties: ' +
      'id, label, action, where action must be a function'
    )
  }
}

/**
* @function module:contextmenu.hasCustomHandler
* @param {string} handlerKey
* @returns {boolean}
*/
export const hasCustomHandler = function (handlerKey) {
  return Boolean(contextMenuExtensions[handlerKey])
}

/**
* @function module:contextmenu.getCustomHandler
* @param {string} handlerKey
* @returns {module:contextmenu.MenuItemAction}
*/
export const getCustomHandler = function (handlerKey) {
  return contextMenuExtensions[handlerKey].action
}

/**
 * Add a command to this editor's canvas menu. Keep command labels as text.
 * @param {HTMLElement} host
 * @param {module:contextmenu.MenuItem} item
 * @returns {void}
 */
export const appendCommand = (host, item) => {
  validateItem(item)
  const menu = host?.shadowRoot?.getElementById('cmenu_canvas')
  if (!menu) throw new Error('Initialize the editor before adding a menu command')
  const href = '#' + item.id
  if ([...menu.querySelectorAll('a')].some(a => a.getAttribute('href') === href)) {
    throw new Error('Menu command already exists: ' + item.id)
  }
  const row = document.createElement('li')
  row.dataset.command = item.id
  if (!menu.querySelector('li[data-command]')) row.classList.add('separator')
  const link = document.createElement('a')
  link.setAttribute('href', href)
  link.textContent = item.label
  if (item.shortcut) {
    const hint = document.createElement('span')
    hint.className = 'shortcut'
    hint.textContent = item.shortcut
    link.append(hint)
  }
  link.addEventListener('click', event => {
    event.preventDefault()
    if (row.classList.contains('disabled')) return
    menu.style.display = 'none'
    item.action()
  })
  row.append(link)
  menu.append(row)
}

/**
* @function module:contextmenu.injectExtendedContextMenuItemsIntoDom
* @returns {void}
*/
export const injectExtendedContextMenuItemsIntoDom = function () {
  const host = document.getElementById('se-cmenu_canvas')
  const menu = host?.shadowRoot?.getElementById('cmenu_canvas')
  if (!menu) return
  const existing = new Set([...menu.querySelectorAll('li[data-command]')].map(row => row.dataset.command))
  for (const item of Object.values(contextMenuExtensions)) {
    if (!existing.has(item.id)) appendCommand(host, item)
  }
}

/**
* @function module:contextmenu.resetCustomMenus
* @returns {void}
*/
export const resetCustomMenus = function () { contextMenuExtensions = {} }
