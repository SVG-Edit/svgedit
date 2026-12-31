// A native menu button. Keep the host's close/whenClosed API for extensions.
export default class ElixMenuButton extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; }
        #popupToggle { display: inline-flex; align-items: center; gap: 4px; color: inherit;
          background: var(--icon-bg-color, #5a6162); border: 1px solid #777;
          font: inherit; cursor: pointer; padding: 4px; }
        #buttonLabel { display: inline-flex; align-items: center; gap: 4px; }
        #menu { position: fixed; inset: auto; margin: 0; padding: 2px;
          color: white; background: var(--icon-bg-color, #5a6162); border: 1px solid #777;
          min-width: max-content; max-height: 85vh; overflow: auto; box-shadow: 0 3px 8px #0005; }
        #menu[hidden] { display: none; }
      </style>
      <button id="popupToggle" part="popup-toggle" type="button" aria-haspopup="menu" aria-expanded="false">
        <span id="buttonLabel"><span id="menuLabelText"></span></span><span aria-hidden="true">▾</span>
      </button>
      <div id="menu" part="menu" role="menu" popover="auto" hidden><slot></slot></div>`
    this.$toggle = this.shadowRoot.getElementById('popupToggle')
    this.$popup = this.shadowRoot.getElementById('menu')
    this.$slot = this.$popup.querySelector('slot')
    this.opened = false
    this.closeFinished = true
    this.closedResult = Promise.resolve()
    this.$toggle.addEventListener('click', () => this.opened ? this.close() : this.open())
    this.$toggle.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
      event.preventDefault()
      if (!this.opened) this.open()
      this.focusItem(event.key === 'ArrowDown' ? 0 : this.items.length - 1)
    })
    this.$popup.addEventListener('click', event => {
      if (!event.composedPath().some(node => node.localName === 'se-menu-item')) return
      this.close()
      // A pointer command returns control to the drawing. In particular a
      // modal opened by this command must not restore focus to the button in
      // Firefox and leave the editor's global shortcuts disabled.
      // Keyboard activation retains the usual accessible menu focus.
      if (event.detail > 0) this.$toggle.blur()
    }, true)
    this.$popup.addEventListener('keydown', event => this.onMenuKey(event))
    this.$popup.addEventListener('toggle', () => {
      if (this.opened && !this.$popup.matches(':popover-open')) this.finishClose(false)
    })
    this.outside = event => {
      if (this.opened && !event.composedPath().includes(this)) this.close(false)
    }
  }

  connectedCallback () {
    const label = this.getAttribute('aria-label')
    if (label) this.$toggle.setAttribute('aria-label', label)
    document.addEventListener('pointerdown', this.outside, true)
  }

  disconnectedCallback () {
    document.removeEventListener('pointerdown', this.outside, true)
    if (this.opened) this.finishClose(false)
  }

  get items () {
    // The menu's slot receives a slot from the outer se-menu.
    return this.$slot.assignedElements({ flatten: true }).filter(item => item.localName === 'se-menu-item' && !item.hidden && !item.hasAttribute('disabled'))
  }

  focusItem (index) {
    const items = this.items
    if (!items.length) return
    items[(index + items.length) % items.length].focus()
  }

  onMenuKey (event) {
    const index = this.items.findIndex(item => event.composedPath().includes(item))
    switch (event.key) {
      case 'ArrowDown': this.focusItem(index + 1); break
      case 'ArrowUp': this.focusItem(index < 0 ? this.items.length - 1 : index - 1); break
      case 'Home': this.focusItem(0); break
      case 'End': this.focusItem(this.items.length - 1); break
      case 'Escape': this.close(); break
      case 'Tab': this.close(false); return
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  open () {
    if (this.opened) return
    this.opened = true
    this.closeFinished = false
    this.closedResult = new Promise(resolve => { this.resolveClosed = resolve })
    this.$popup.hidden = false
    if (typeof this.$popup.showPopover === 'function') this.$popup.showPopover()
    const rect = this.$toggle.getBoundingClientRect()
    const width = this.$popup.offsetWidth
    const height = this.$popup.offsetHeight
    this.$popup.style.left = Math.max(0, Math.min(rect.left, window.innerWidth - width)) + 'px'
    this.$popup.style.top = Math.max(0, rect.bottom + height <= window.innerHeight ? rect.bottom : rect.top - height) + 'px'
    this.$toggle.setAttribute('aria-expanded', 'true')
    this.focusItem(0)
  }

  close (restoreFocus = true) {
    if (!this.opened) return
    if (typeof this.$popup.hidePopover === 'function' && this.$popup.matches(':popover-open')) this.$popup.hidePopover()
    this.finishClose(restoreFocus)
  }

  finishClose (restoreFocus) {
    if (!this.opened) return
    this.opened = false
    this.closeFinished = true
    this.$popup.hidden = true
    this.$toggle.setAttribute('aria-expanded', 'false')
    if (restoreFocus) this.$toggle.focus()
    this.resolveClosed()
    this.dispatchEvent(new Event('close'))
  }

  whenClosed () { return this.closedResult }
}

customElements.define('elix-menu-button', ElixMenuButton)
