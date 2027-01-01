// Native modal with the same choices/opened/whenClosed contract as the
// previous dialog. Each invocation owns its own result and lifetime.
export default class SePlainAlertDialog extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: block; position: fixed; inset: 0; pointer-events: none; }
        dialog { pointer-events: auto; padding: 1em; background: #ccc; width: 300px; max-width: calc(100vw - 3em);
          border: 1px outset #777; font: .8em Verdana, Helvetica, sans-serif; border-radius: 5px; }
        dialog::backdrop { background: rgba(0,0,0,.45); }
        #se-content-alert { height: 95px; background: #ddd; overflow: auto; text-align: left;
          border: 1px solid #5a6162; padding: 1em; border-radius: 5px; }
        #choiceButtonContainer { margin-top: 1em; text-align: center; }
        button { margin: 0 .35em; }
      </style>
      <dialog part="frame" aria-label="Alert">
        <div id="se-content-alert"><slot></slot></div>
        <div id="choiceButtonContainer" part="choice-button-container" tabindex="-1"></div>
      </dialog>`
    this.$nativeDialog = this.shadowRoot.querySelector('dialog')
    this.$choices = this.shadowRoot.getElementById('choiceButtonContainer')
    this.choices = []
    this.keyChoice = null
    this.result = Promise.resolve({ choice: undefined })
    this.$nativeDialog.addEventListener('cancel', event => {
      event.preventDefault()
      this.keyChoice = 'Cancel'
      this.close('Cancel')
    })
    // A touch in the gap between choices must not activate the nearest button.
    this.$choices.addEventListener('touchstart', event => {
      if (!event.cancelable || event.touches.length !== 1) return
      const { clientX, clientY } = event.touches[0]
      const button = event.target.closest('button')
      const rect = button?.getBoundingClientRect()
      if (!rect || clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) {
        event.preventDefault()
        this.$choices.focus()
      }
    }, { passive: false })
  }

  get opened () {
    return this.$nativeDialog.open
  }

  open () {
    if (this.opened) return
    this.keyChoice = null
    this.$choices.replaceChildren()
    for (const choice of this.choices) {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('part', 'choice-button')
      button.textContent = choice
      button.addEventListener('click', () => this.close(choice))
      this.$choices.append(button)
    }
    this.result = new Promise(resolve => { this.resolveChoice = resolve })
    if (!this.isConnected) document.body.append(this)
    this.$nativeDialog.showModal()
    // Do not let a held Enter key activate the first choice of a confirmation.
    if (this.choices.length > 1) this.$choices.focus()
  }

  close (choice) {
    if (!this.opened) return
    this.$nativeDialog.close()
    this.remove()
    this.resolveChoice({ choice })
    this.dispatchEvent(new Event('close'))
  }

  whenClosed () {
    return this.result
  }
}

// Keep this historical selector for embedding applications.
customElements.define('se-elix-alert-dialog', SePlainAlertDialog)
