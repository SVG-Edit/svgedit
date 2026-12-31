/* globals svgEditor */
import cMenuDialogHTML from './cmenuDialog.html'
const template = document.createElement('template')
template.innerHTML = cMenuDialogHTML
/**
 * @class SeCMenuDialog
 */
export class SeCMenuDialog extends HTMLElement {
  /**
    * @function constructor
    */
  constructor () {
    super()
    // create the shadowDom and insert the template
    this._shadowRoot = this.attachShadow({ mode: 'open' })
    this._shadowRoot.append(template.content.cloneNode(true))
    this._workarea = document.getElementById('workarea')
    this.$dialog = this._shadowRoot.querySelector('#cmenu_canvas')
    this.$copyLink = this._shadowRoot.querySelector('#se-copy')
    this.$cutLink = this._shadowRoot.querySelector('#se-cut')
    this.$pasteLink = this._shadowRoot.querySelector('#se-paste')
    this.$pasteInPlaceLink = this._shadowRoot.querySelector('#se-paste-in-place')
    this.$deleteLink = this._shadowRoot.querySelector('#se-delete')
    this.$groupLink = this._shadowRoot.querySelector('#se-group')
    this.$ungroupLink = this._shadowRoot.querySelector('#se-ungroup')
    this.$moveFrontLink = this._shadowRoot.querySelector('#se-move-front')
    this.$moveUpLink = this._shadowRoot.querySelector('#se-move-up')
    this.$moveDownLink = this._shadowRoot.querySelector('#se-move-down')
    this.$moveBackLink = this._shadowRoot.querySelector('#se-move-back')
    this._matchLinks = ['fill', 'stroke', 'stroke_width', 'type'].map(property => ({
      action: 'same_' + property,
      link: this._shadowRoot.querySelector('#se-same-' + property.replace('_', '-'))
    }))
    this._menuLinks = new Map([
      ...this._matchLinks.map(({ action, link }) => ['#' + action, link]),
      ['#cut', this.$cutLink],
      ['#copy', this.$copyLink],
      ['#paste', this.$pasteLink],
      ['#paste_in_place', this.$pasteInPlaceLink],
      ['#delete', this.$deleteLink],
      ['#group', this.$groupLink],
      ['#ungroup', this.$ungroupLink],
      ['#move_front', this.$moveFrontLink],
      ['#move_up', this.$moveUpLink],
      ['#move_down', this.$moveDownLink],
      ['#move_back', this.$moveBackLink]
    ])
  }

  /**
   * @function init
   * @param {any} name
   * @returns {void}
   */
  init (i18next) {
    for (const { action, link } of this._matchLinks) {
      link.textContent = i18next.t('tools.' + action)
    }
    this.setAttribute('tools-cut', i18next.t('tools.cut'))
    this.setAttribute('tools-copy', i18next.t('tools.copy'))
    this.setAttribute('tools-paste', i18next.t('tools.paste'))
    this.setAttribute('tools-paste_in_place', i18next.t('tools.paste_in_place'))
    this.setAttribute('tools-delete', i18next.t('tools.delete'))
    this.setAttribute('tools-group', i18next.t('tools.group'))
    this.setAttribute('tools-ungroup', i18next.t('tools.ungroup'))
    this.setAttribute('tools-move_front', i18next.t('tools.move_front'))
    this.setAttribute('tools-move_up', i18next.t('tools.move_up'))
    this.setAttribute('tools-move_down', i18next.t('tools.move_down'))
    this.setAttribute('tools-move_back', i18next.t('tools.move_back'))
  }

  /**
   * @function observedAttributes
   * @returns {any} observed
   */
  static get observedAttributes () {
    return ['disableallmenu', 'enablemenuitems', 'disablemenuitems', 'tools-cut',
      'tools-copy', 'tools-paste', 'tools-paste_in_place', 'tools-delete', 'tools-group',
      'tools-ungroup', 'tools-move_front', 'tools-move_up', 'tools-move_down',
      'tools-move_back']
  }

  /**
   * @function attributeChangedCallback
   * @param {string} name
   * @param {string} oldValue
   * @param {string} newValue
   * @returns {void}
   */
  attributeChangedCallback (name, oldValue, newValue) {
    let eles = []
    let textnode
    const sdowRoot = this._shadowRoot
    switch (name) {
      case 'disableallmenu':
        if (newValue === 'true') {
          const elesli = sdowRoot.querySelectorAll('li')
          elesli.forEach(function (eleli) {
            eleli.classList.add('disabled')
          })
        }
        break
      case 'enablemenuitems':
        eles = newValue.split(',')
        eles.forEach((ele) => {
          const selEle = this._menuLinks.get(ele) || sdowRoot.querySelector('a[href*="' + ele + '"]')
          selEle.parentElement.classList.remove('disabled')
        })
        break
      case 'disablemenuitems':
        eles = newValue.split(',')
        eles.forEach((ele) => {
          const selEle = this._menuLinks.get(ele) || sdowRoot.querySelector('a[href*="' + ele + '"]')
          selEle.parentElement.classList.add('disabled')
        })
        break
      case 'tools-cut':
        textnode = document.createTextNode(newValue)
        this.$cutLink.prepend(textnode)
        break
      case 'tools-copy':
        textnode = document.createTextNode(newValue)
        this.$copyLink.prepend(textnode)
        break
      case 'tools-paste':
        this.$pasteLink.textContent = newValue
        break
      case 'tools-paste_in_place':
        this.$pasteInPlaceLink.textContent = newValue
        break
      case 'tools-delete':
        textnode = document.createTextNode(newValue)
        this.$deleteLink.prepend(textnode)
        break
      case 'tools-group':
        textnode = document.createTextNode(newValue)
        this.$groupLink.prepend(textnode)
        break
      case 'tools-ungroup':
        textnode = document.createTextNode(newValue)
        this.$ungroupLink.prepend(textnode)
        break
      case 'tools-move_front':
        textnode = document.createTextNode(newValue)
        this.$moveFrontLink.prepend(textnode)
        break
      case 'tools-move_up':
        textnode = document.createTextNode(newValue)
        this.$moveUpLink.prepend(textnode)
        break
      case 'tools-move_down':
        textnode = document.createTextNode(newValue)
        this.$moveDownLink.prepend(textnode)
        break
      case 'tools-move_back':
        textnode = document.createTextNode(newValue)
        this.$moveBackLink.prepend(textnode)
        break
      default:
      // super.attributeChangedCallback(name, oldValue, newValue);
        break
    }
  }

  /**
   * @function get
   * @returns {any}
   */
  get disableallmenu () {
    return this.getAttribute('disableallmenu')
  }

  /**
   * @function set
   * @returns {void}
   */
  set disableallmenu (value) {
    this.setAttribute('disableallmenu', value)
  }

  /**
   * @function get
   * @returns {any}
   */
  get enablemenuitems () {
    return this.getAttribute('enablemenuitems')
  }

  /**
   * @function set
   * @returns {void}
   */
  set enablemenuitems (value) {
    this.setAttribute('enablemenuitems', value)
  }

  /**
   * @function get
   * @returns {any}
   */
  get disablemenuitems () {
    return this.getAttribute('disablemenuitems')
  }

  /**
   * @function set
   * @returns {void}
   */
  set disablemenuitems (value) {
    this.setAttribute('disablemenuitems', value)
  }

  /**
   * @function connectedCallback
   * @returns {void}
   */
  connectedCallback () {
    const current = this
    const menu = current.$dialog
    const commands = () => [...menu.querySelectorAll('li:not(.disabled) > a')]
    let previousFocus
    const openMenu = (clientX, clientY) => {
      if (document.activeElement !== current) previousFocus = document.activeElement
      for (const link of menu.querySelectorAll('li > a')) {
        link.parentElement.setAttribute('role', 'none')
        link.setAttribute('role', 'menuitem')
        link.setAttribute('aria-disabled', link.parentElement.classList.contains('disabled'))
        link.tabIndex = -1
      }
      // Measure the translated menu, including any extension commands.
      menu.style.display = 'block'
      const x = Math.max(0, Math.min(clientX, window.innerWidth - menu.offsetWidth))
      const y = Math.max(0, Math.min(clientY, window.innerHeight - menu.offsetHeight))
      menu.style.left = (x + window.scrollX) + 'px'
      menu.style.top = (y + window.scrollY) + 'px'
      const first = commands()[0] || menu
      first.focus()
    }
    const onMenuOpenHandler = e => {
      e.preventDefault()
      openMenu(e.clientX, e.clientY)
    }
    const closeMenu = () => {
      // Hiding the menu may only release focus on the next layout. Until
      // then a second keyboard shortcut would still target a hidden link.
      current._shadowRoot.activeElement?.blur()
      menu.style.display = 'none'
      previousFocus?.focus({ preventScroll: true })
    }
    const onMenuCloseHandler = e => {
      if (menu.style.display === 'block' && e.target !== current && e.button !== 2) menu.style.display = 'none'
    }
    const onKeyDownHandler = e => {
      if (menu.style.display !== 'block') {
        if (!(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) return
        const canvas = svgEditor.svgCanvas
        const selected = canvas.getSelectedElements()[0]
        if (!selected || ![document.body, current._workarea, canvas.getDOMContainer(), selected].includes(e.target)) return
        e.preventDefault()
        const box = selected.getBoundingClientRect()
        openMenu(box.left, box.bottom)
        return
      }
      // Menu keys must not move or delete the artwork behind the menu.
      if (e.target !== current && e.key !== 'Escape') return
      if (!['Tab', 'Escape', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) return
      e.stopPropagation()
      if (e.key === 'Tab') {
        menu.style.display = 'none'
        return
      }
      e.preventDefault()
      if (e.key === 'Escape') return closeMenu()
      const links = commands()
      if (!links.length) return
      const index = links.indexOf(current._shadowRoot.activeElement)
      switch (e.key) {
        case 'Home': links[0].focus(); break
        case 'End': links.at(-1).focus(); break
        case 'ArrowDown': links[(index + 1) % links.length].focus(); break
        case 'ArrowUp': links.at(index > 0 ? index - 1 : -1).focus(); break
        case 'Enter':
        case ' ': links[index]?.click(); break
      }
    }
    const onMenuClickHandler = (e, action) => {
      e.preventDefault()
      if (e.currentTarget.parentElement.classList.contains('disabled')) return
      closeMenu()
      const triggerEvent = new CustomEvent('change', {
        detail: {
          trigger: action
        }
      })
      this.dispatchEvent(triggerEvent)
    }
    this._workarea.addEventListener('contextmenu', onMenuOpenHandler)
    document.addEventListener('mousedown', onMenuCloseHandler, { capture: true })
    document.addEventListener('keydown', onKeyDownHandler, { capture: true })
    for (const { action, link } of this._matchLinks) {
      svgEditor.$click(link, evt => onMenuClickHandler(evt, action))
    }
    svgEditor.$click(this.$cutLink, (evt) => onMenuClickHandler(evt, 'cut'))
    svgEditor.$click(this.$copyLink, (evt) => onMenuClickHandler(evt, 'copy'))
    svgEditor.$click(this.$pasteLink, (evt) => onMenuClickHandler(evt, 'paste'))
    svgEditor.$click(this.$pasteInPlaceLink, (evt) => onMenuClickHandler(evt, 'paste_in_place'))
    svgEditor.$click(this.$deleteLink, (evt) => onMenuClickHandler(evt, 'delete'))
    svgEditor.$click(this.$groupLink, (evt) => onMenuClickHandler(evt, 'group'))
    svgEditor.$click(this.$ungroupLink, (evt) => onMenuClickHandler(evt, 'ungroup'))
    svgEditor.$click(this.$moveFrontLink, (evt) => onMenuClickHandler(evt, 'move_front'))
    svgEditor.$click(this.$moveUpLink, (evt) => onMenuClickHandler(evt, 'move_up'))
    svgEditor.$click(this.$moveDownLink, (evt) => onMenuClickHandler(evt, 'move_down'))
    svgEditor.$click(this.$moveBackLink, (evt) => onMenuClickHandler(evt, 'move_back'))
  }
}

// Register
customElements.define('se-cmenu_canvas-dialog', SeCMenuDialog)
