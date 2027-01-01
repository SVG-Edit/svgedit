const decimalPlaces = number => {
  const [mantissa, exponent = 0] = String(number).split('e')
  return Math.max(0, (mantissa.split('.')[1] || '').length - Number(exponent))
}

// Text-based spin box: SVG fields may contain units that type=number rejects.
// Preserve the legacy host value, step and shadow-part contract.
class NumberSpinBox extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-flex; vertical-align: middle; box-sizing: border-box; align-items: stretch; }
        input { font: inherit; min-width: 0; width: 3em; flex: 1; padding: 0 2px;
          border: 1px solid #777; border-radius: 3px 0 0 3px; background: inherit; color: inherit; }
        .buttons { display: flex; flex-direction: column; }
        button { flex: 1; min-height: 0; line-height: 1; font-size: 8px; padding: 0 2px;
          border: 1px solid #777; background: #ddd; color: #333; cursor: pointer; }
      </style>
      <input id="input" part="input" type="text" inputmode="decimal" aria-label="Value"/>
      <div class="buttons">
        <button type="button" id="upButton" part="spin-button" tabindex="-1" aria-label="Increase">▲</button>
        <button type="button" id="downButton" part="spin-button" tabindex="-1" aria-label="Decrease">▼</button>
      </div>`
    for (const [id, direction] of [['upButton', 1], ['downButton', -1]]) {
      const button = this.shadowRoot.getElementById(id)
      button.addEventListener('mousedown', event => event.preventDefault())
      button.addEventListener('click', () => this.changeBy(direction))
    }
    this.shadowRoot.addEventListener('keydown', event => {
      if (event.target.id !== 'input' || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      this.changeBy(event.key === 'ArrowUp' ? 1 : -1)
    })
    // A native change stays inside the shadow root; the outer field decides
    // when a typed value is committed.
  }

  static get observedAttributes () { return ['value'] }

  attributeChangedCallback (name, oldValue, newValue) {
    if (name === 'value' && oldValue !== newValue) this.value = newValue ?? ''
  }

  get value () { return this.shadowRoot.getElementById('input').value }
  set value (value) { this.shadowRoot.getElementById('input').value = value ?? '' }

  get min () { return this.hasAttribute('min') ? Number(this.getAttribute('min')) : null }

  set min (value) {
    if (value === null) this.removeAttribute('min')
    else this.setAttribute('min', value)
  }

  get max () { return this.hasAttribute('max') ? Number(this.getAttribute('max')) : null }

  set max (value) {
    if (value === null) this.removeAttribute('max')
    else this.setAttribute('max', value)
  }

  get step () { return Number(this.getAttribute('step')) || 1 }
  set step (value) { this.setAttribute('step', value) }

  stepUp () { this.changeBy(1) }
  stepDown () { this.changeBy(-1) }

  changeBy (direction) {
    const previous = this.value
    const length = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|cm|mm|q|in|pt|pc|em|ex|rem|%)?$/i.exec(previous.trim())
    const numeric = length ? Number(length[1]) : parseFloat(previous)
    const unit = length?.[2] ?? ''
    const step = this.step
    // A whole step must preserve a fractional starting value, e.g. 12.5 + 5.
    const precision = Math.max(decimalPlaces(numeric), decimalPlaces(step))
    let next = Number(((Number.isFinite(numeric) ? numeric : 0) + direction * step).toFixed(Math.min(precision, 12)))
    // Match the previous stepping contract: reject a step beyond the bound
    // in the direction of travel, instead of snapping to that bound.
    // Let the outer field finish a pending edit before the selection can change.
    if (direction > 0) {
      if (this.min !== null) next = Math.max(this.min, next)
    } else {
      if (this.max !== null) next = Math.min(this.max, next)
    }
    if ((direction > 0 && this.max !== null && next > this.max) ||
      (direction < 0 && this.min !== null && next < this.min)) {
      this.dispatchEvent(new CustomEvent('step-rejected'))
      return
    }
    const value = String(next) + unit
    if (value === previous) return
    this.value = value
    this.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: { stepped: true } }))
  }
}

export default NumberSpinBox
