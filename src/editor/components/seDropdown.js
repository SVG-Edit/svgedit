import '../dialogs/se-elix/define/NumberSpinBox.js'

// A numeric editor with an optional list of predefined values. Keep the
// existing value/label attributes and change detail for extension consumers.
class Dropdown extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-flex; align-items: center; }
        button { font: inherit; }
        #options[hidden] { display: none; }
        #options { position: fixed; inset: auto; margin: 0; padding: 4px; background: #e8e8e8; border: 1px solid #5a6162; }
        ::slotted(*) { display: block; padding: 4px; cursor: pointer; }
      </style>
      <img src="logo.svg" alt="" width="18" height="18"/>
      <elix-number-spin-box id="input"></elix-number-spin-box>
      <button type="button" aria-label="Show options" aria-expanded="false">▾</button>
      <div id="options" popover="auto" hidden><slot></slot></div>`
    this.$img = this.shadowRoot.querySelector('img')
    this.$input = this.shadowRoot.getElementById('input')
    this.$button = this.shadowRoot.querySelector('button')
    this.$options = this.shadowRoot.getElementById('options')
    this.committedValue = this.value
    this.$button.addEventListener('click', () => this.$options.hidden ? this.open() : this.close())
    this.$input.addEventListener('change', event => {
      event.stopPropagation()
      this.#commitInput()
    })
    this.$input.shadowRoot.addEventListener('change', () => this.#commitInput())
    this.$input.shadowRoot.addEventListener('keydown', event => {
      // The final IME keydown can come after compositionend.
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      this.#commitInput()
    })
    this.$options.addEventListener('click', event => {
      const option = event.composedPath().find(node => node.hasAttribute?.('value'))
      if (!option) return
      this.value = option.getAttribute('value')
      this.close()
      this.emitChange()
    })
    this.$options.addEventListener('toggle', () => {
      if (!this.$options.matches(':popover-open')) this.close()
    })
  }

  static get observedAttributes () { return ['title', 'src', 'inputsize', 'value'] }

  attributeChangedCallback (name, oldValue, newValue) {
    if (oldValue === newValue || name === 'title') return
    this[name] = newValue
  }

  get src () { return this.$img.getAttribute('src') }
  set src (value) { this.$img.setAttribute('src', value) }
  get inputsize () { return this.$input.shadowRoot.getElementById('input').style.width }
  set inputsize (value) { this.$input.shadowRoot.getElementById('input').style.width = value }
  get value () { return this.$input.value }
  set value (value) {
    this.$input.value = value
    this.committedValue = this.value
  }

  #commitInput () {
    if (this.value === this.committedValue) return
    this.committedValue = this.value
    this.emitChange()
  }

  emitChange () {
    this.dispatchEvent(new CustomEvent('change', { detail: { value: this.value } }))
  }

  open () {
    this.$options.hidden = false
    const rect = this.getBoundingClientRect()
    this.$options.style.left = rect.left + 'px'
    this.$options.style.top = rect.bottom + 'px'
    if (typeof this.$options.showPopover === 'function') this.$options.showPopover()
    this.$button.setAttribute('aria-expanded', 'true')
  }

  close () {
    if (typeof this.$options.hidePopover === 'function' && this.$options.matches(':popover-open')) this.$options.hidePopover()
    this.$options.hidden = true
    this.$button.setAttribute('aria-expanded', 'false')
  }
}

customElements.define('se-dropdown', Dropdown)
