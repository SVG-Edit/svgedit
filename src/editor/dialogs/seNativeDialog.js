// Keep the dialog host API independent of the implementation, so existing
// editor dialogs and extensions can keep using open(), close() and close events.
export class SeNativeDialog extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { position: fixed; inset: 0; pointer-events: none; }
        :host([closed]) { display: none; }
        dialog { pointer-events: auto; padding: 0; border: 0; background: transparent; color: inherit; max-width: 95vw; max-height: 95vh; }
        dialog::backdrop { background: rgba(0, 0, 0, .45); }
        /* The existing templates contain floated fieldsets. Establish a
           formatting context on each panel so its background and border
           encompass the fields, rather than just its non-floating buttons. */
        ::slotted(div:not(.overlay)) { display: flow-root; }
        ::slotted(.overlay) { display: none !important; }
      </style>
      <dialog part="frame"><slot></slot></dialog>`
    this.$nativeDialog = this.shadowRoot.querySelector('dialog')
    this.$nativeDialog.addEventListener('cancel', event => {
      event.preventDefault()
      this.close()
    })
  }

  get opened () {
    return this.$nativeDialog.open
  }

  open () {
    if (this.opened) return
    const label = this.getAttribute('aria-label')
    if (label) this.$nativeDialog.setAttribute('aria-label', label)
    this.removeAttribute('closed')
    this.$nativeDialog.showModal()
  }

  close () {
    if (!this.opened) return
    this.$nativeDialog.close()
    this.setAttribute('closed', '')
    this.dispatchEvent(new Event('close'))
  }
}

// The legacy tag is retained for existing extension templates.
customElements.define('elix-dialog', SeNativeDialog)
