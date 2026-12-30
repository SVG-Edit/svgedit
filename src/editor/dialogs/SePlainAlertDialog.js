import PlainAlertDialog from 'elix/src/plain/PlainAlertDialog.js'
import PlainBorderButton from 'elix/src/plain/PlainBorderButton.js'
import { defaultState, firstRender, ids, keydown, render, template } from 'elix/src/base/internal.js'
import { fragmentFrom } from 'elix/src/core/htmlLiterals.js'

class DialogChoice extends PlainBorderButton {
  get [template] () {
    const result = super[template]
    // Firefox can target the label slot without firing a click on touch.
    // Let the native button receive taps across its full surface.
    result.content.querySelector('slot').style.pointerEvents = 'none'
    return result
  }
}

/**
 * @class SePlainAlertDialog
 */
export default class SePlainAlertDialog extends PlainAlertDialog {
  get [defaultState] () {
    return { ...super[defaultState], choiceButtonPartType: DialogChoice }
  }

  [render] (changed) {
    super[render](changed)
    if (this[firstRender]) {
      // Elix reads the click target's text as the answer. The space around
      // the buttons would submit all their labels together (e.g. "OkCancel").
      const choices = this[ids].choiceButtonContainer
      choices.tabIndex = -1
      choices.addEventListener('click', event => {
        if (event.target !== choices) return
        event.stopImmediatePropagation()
        choices.focus() // Keep Escape in the dialog, away from the menu behind it.
      }, { capture: true })

      // Touch hit testing can snap a tap in the gap to the nearest button.
      // Suppress its synthetic click if the touch started outside that choice.
      choices.addEventListener('touchstart', event => {
        if (!event.cancelable || event.touches.length !== 1) return
        const { clientX, clientY } = event.touches[0]
        const { left, right, top, bottom } = event.target.getBoundingClientRect()
        if (event.target === choices || clientX < left || clientX >= right || clientY < top || clientY >= bottom) {
          event.preventDefault()
          choices.focus()
        }
      }, { passive: false })
    }
  }

  /**
    * @function get
    * @returns {PlainObject}
  */
  get [template] () {
    const result = super[template]
    // Replace the default slot with a new default slot and a button container.
    const defaultSlot = result.content.querySelector('#frameContent')
    if (defaultSlot) {
      defaultSlot.replaceWith(fragmentFrom.html`
        <div id="alertDialogContent">
          <div id="se-content-alert">
            <slot></slot>
          </div>
          <div id="choiceButtonContainer" part="choice-button-container"></div>
        </div>
      `)
    }
    result.content.append(
      fragmentFrom.html`
        <style>
          [part~="frame"] {
            padding: 1em;
            background: #CCC;
            width: 300px;
            border: 1px outset #777;
            font-size: 0.8em;
            font-family: Verdana,Helvetica,sans-serif;
            border-radius: 5px;
            -moz-border-radius: 5px;
            -webkit-border-radius: 5px;
          }

          [part~="choice-button-container"] {
            margin-top: 1em;
            text-align: center;
          }

          [part~="choice-button"]:not(:first-child) {
            margin-left: 0.5em;
          }
          #se-content-alert{
            height: 95px;
            background: #DDD;
            overflow: auto;
            text-align: left;
            border: 1px solid #5a6162;
            padding: 1em;
            border-radius: 5px;
            -moz-border-radius: 5px;
            -webkit-border-radius: 5px;
          }
        </style>
      `
    )
    return result
  }

  /**
   * Tracks if users wants to cancel (close dialog without any changes) with Esc
   * if null - seConfirm will use responce.choice
   */
  keyChoice = null

  get [keydown] () {
    /**
     * Listens to Esc key to close dialog
     */
    return (e) => {
      if (e.key === 'Escape') {
        this.keyChoice = 'Cancel'
        this.close()
      }
    }
  }
}

customElements.define('se-elix-alert-dialog', SePlainAlertDialog)
