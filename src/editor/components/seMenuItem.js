/* globals svgEditor */
import { t } from '../locale.js'
import { getPressedShortcut, normalizeShortcut } from '../shortcut.js'
const template = document.createElement('template')
template.innerHTML = `
  <style>
  :host { display: block; }
  button { font: inherit; color: inherit; border: 0; background: transparent; text-align: left;
    cursor: pointer; width: 100%; padding: 2px; }
  button:hover, button:focus-visible { background: var(--icon-bg-color-hover, #777); }
  </style>
  <button type="button" role="menuitem" tabindex="-1">
    <div style="display:flex; align-items: center;">
      <img src="logo.svg" alt="icon" style="display:none;" width="24"/>
      <span style="margin-left: 7px;"></span>
    </div>
  </button>
`
/**
 * @class SeMenuItem
 */
export class SeMenuItem extends HTMLElement {
  /**
    * @function constructor
    */
  constructor () {
    super()
    // create the shadowDom and insert the template
    this._shadowRoot = this.attachShadow({ mode: 'open' })
    this._shadowRoot.append(template.content.cloneNode(true))
    this.$img = this._shadowRoot.querySelector('img')
    this.$label = this._shadowRoot.querySelector('span')
    this.$menuitem = this._shadowRoot.querySelector('button')
    this.imgPath = svgEditor.configObj.curConfig.imgPath
  }

  /**
   * @function observedAttributes
   * @returns {any} observed
   */
  static get observedAttributes () {
    return ['label', 'src', 'disabled']
  }

  /**
   * @function attributeChangedCallback
   * @param {string} name
   * @param {string} oldValue
   * @param {string} newValue
   * @returns {void}
   */
  attributeChangedCallback (name, oldValue, newValue) {
    let shortcut = ''
    if (oldValue === newValue) return
    switch (name) {
      case 'disabled':
        this.$menuitem.disabled = newValue !== null
        break
      case 'src':
        this.$img.style.display = 'inline-block'
        this.$img.setAttribute('src', this.imgPath + '/' + newValue)
        break
      case 'label':
        shortcut = this.getAttribute('shortcut')
        this.$label.textContent = `${t(newValue)} ${shortcut ? `(${shortcut})` : ''}`
        break
      default:
        console.error(`unknown attribute: ${name}`)
        break
    }
  }

  get disabled () {
    return this.hasAttribute('disabled')
  }

  set disabled (value) {
    this.toggleAttribute('disabled', Boolean(value))
  }

  click () {
    if (!this.disabled) super.click()
  }

  /**
   * @function get
   * @returns {any}
   */
  get label () {
    return this.getAttribute('label')
  }

  /**
   * @function set
   * @returns {void}
   */
  set label (value) {
    this.setAttribute('label', value)
  }

  /**
   * @function get
   * @returns {any}
   */
  get src () {
    return this.getAttribute('src')
  }

  /**
   * @function set
   * @returns {void}
   */
  set src (value) {
    this.setAttribute('src', value)
  }

  focus () {
    this.$menuitem.focus()
  }

  /**
   * @function connectedCallback
   * @returns {void}
   */
  connectedCallback () {
    // capture shortcuts
    const shortcut = this.getAttribute('shortcut')
    if (shortcut) {
      this.onShortcut = (e) => {
        // only track keyboard shortcuts for the body containing the SVG-Editor
        if (this.hidden || this.$menuitem.disabled || e.target.nodeName !== 'BODY') return
        if (normalizeShortcut(shortcut) !== getPressedShortcut(e)) return
        if (!e.repeat || !this.hasAttribute('no-repeat')) this.click()
        e.preventDefault()
      }
      document.addEventListener('keydown', this.onShortcut)
    }
  }

  disconnectedCallback () {
    if (this.onShortcut) document.removeEventListener('keydown', this.onShortcut)
  }
}

// Register
customElements.define('se-menu-item', SeMenuItem)
