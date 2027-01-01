/**
 * @file ext-eyedropper.js
 *
 * @license MIT
 *
 * @copyright 2010 Jeff Schiller
 * @copyright 2021 OptimistikSAS
 *
 */
import { getDrawnStyle, withoutWireframe } from '../../drawnStyle.js'

const name = 'eyedropper'

// Keep the computed unit (including percentages) when copying dash positions.
const dashStyle = (elem, name) => withoutWireframe(elem, () => getComputedStyle(elem).getPropertyValue(name))

const loadExtensionTranslation = async function (svgEditor) {
  let translationModule
  const lang = svgEditor.i18next.language
  try {
    translationModule = await import(`./locale/${lang}.js`)
  } catch (_error) {
    console.warn(`Missing translation (${lang}) for ${name} - using 'en'`)
    translationModule = await import('./locale/en.js')
  }
  svgEditor.i18next.addResourceBundle(lang, name, translationModule.default)
}

export default {
  name,
  async init () {
    const svgEditor = this
    const { svgCanvas } = svgEditor
    await loadExtensionTranslation(svgEditor)
    const { ChangeElementCommand } = svgCanvas.history
    // svgdoc = S.svgroot.parentNode.ownerDocument,
    const addToHistory = (cmd) => { svgCanvas.undoMgr.addCommandToHistory(cmd) }
    const currentStyle = {}
    const { $id, $click } = svgCanvas

    // Helper to show what style is currectly picked
    const helperCursor = document.createElement('div')
    helperCursor.style.width = '14px'
    helperCursor.style.height = '14px'
    helperCursor.style.position = 'absolute'
    svgEditor.workarea.appendChild(helperCursor)

    const styleHelper = () => {
      const mode = svgCanvas.getMode()

      if (mode === name) {
        helperCursor.style.display = 'block'

        const strokeWidthNum = Number(currentStyle.strokeWidth)
        const borderStyle = currentStyle.strokeDashArray === 'none' || !currentStyle.strokeDashArray ? 'solid' : 'dotted'

        helperCursor.style.background = currentStyle.fillPaint ?? 'transparent'
        helperCursor.style.opacity = currentStyle.opacity ?? 1
        helperCursor.style.border = (strokeWidthNum > 0 && currentStyle.strokePaint && currentStyle.strokePaint !== 'none') ? `2px ${borderStyle} ${currentStyle.strokePaint}` : 'none'
      }
    }

    const resetCurrentStyle = () => {
      const keys = Object.keys(currentStyle)

      keys.forEach(key => delete currentStyle[key])
    }

    const cancelHandler = () => {
      if (Object.keys(currentStyle).length > 0) {
        resetCurrentStyle()
        styleHelper()
      } else {
        svgEditor.leftPanel.clickSelect()
      }
    }

    /**
     *
     * @param {module:svgcanvas.SvgCanvas#event:ext_selectedChanged|module:svgcanvas.SvgCanvas#event:ext_elementChanged} opts
     * @returns {void}
     */
    const getStyle = (opts) => {
      let elem = null
      if (!opts.multiselected && opts.elems[0] &&
        !['svg', 'g', 'use'].includes(opts.elems[0].nodeName)
      ) {
        elem = opts.elems[0]
        // grab the current style
        currentStyle.fillPaint = getDrawnStyle(elem, 'fill')
        currentStyle.fillOpacity = getDrawnStyle(elem, 'fill-opacity')
        currentStyle.strokePaint = getDrawnStyle(elem, 'stroke')
        currentStyle.strokeOpacity = getDrawnStyle(elem, 'stroke-opacity')
        currentStyle.strokeWidth = getDrawnStyle(elem, 'stroke-width')
        currentStyle.strokeDashArray = dashStyle(elem, 'stroke-dasharray')
        currentStyle.strokeDashOffset = dashStyle(elem, 'stroke-dashoffset')
        currentStyle.strokeLinecap = getDrawnStyle(elem, 'stroke-linecap')
        currentStyle.strokeLinejoin = getDrawnStyle(elem, 'stroke-linejoin')
        currentStyle.miterLimit = getDrawnStyle(elem, 'stroke-miterlimit')
        currentStyle.opacity = getDrawnStyle(elem, 'opacity')
      }
    }

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      callback () {
        // Add the button and its handler(s)
        const title = `${name}:buttons.0.title`
        // const key = `${name}:buttons.0.key`
        const key = 'ctrl+I'
        const buttonTemplate = `
        <se-button id="tool_eyedropper" title="${title}" src="eye_dropper.svg" shortcut=${key}></se-button>
        `
        svgCanvas.insertChildAtIndex($id('tools_left'), buttonTemplate, 12)
        $click($id('tool_eyedropper'), () => {
          if (this.leftPanel.updateLeftPanel('tool_eyedropper')) {
            svgCanvas.setMode(name)
          }
        })

        // enables helper, resets currently picked style if no element selected
        document.addEventListener('modeChange', e => {
          if (svgCanvas.getMode() === name) {
            styleHelper()
          } else {
            helperCursor.style.display = 'none'
          }
          if (svgCanvas.getSelectedElements().length === 0) {
            resetCurrentStyle()
          }
        })

        // Positions helper
        svgEditor.workarea.addEventListener('mousemove', (e) => {
          const x = e.clientX
          const y = e.clientY

          if (svgCanvas.getMode() === name) {
            helperCursor.style.top = y + 'px'
            helperCursor.style.left = x + 12 + 'px'
            styleHelper()
          }
        })

        svgEditor.workarea.addEventListener('mouseleave', e => {
          helperCursor.style.display = 'none'
        })

        // Listens to Esc to reset currently picked style / set Select mode
        document.addEventListener('keydown', e => {
          if (e.key === 'Escape' && svgCanvas.getMode() === name) {
            cancelHandler()
          }
        })
      },
      // if we have selected an element, grab its paint and enable the eye dropper button
      selectedChanged: getStyle,
      mouseDown (opts) {
        const mode = svgCanvas.getMode()
        if (mode === name) {
          const e = opts.event
          const { target } = e
          if (!['svg', 'g', 'use'].includes(target.nodeName)) {
            const changes = {}

            // If some style is picked - applies it to the target, if no style - picks it from the target
            if (Object.keys(currentStyle).length > 0) {
              const change = function (elem, attrname, newvalue) {
                if (!(attrname in changes)) changes[attrname] = elem.getAttribute(attrname)
                elem.setAttribute(attrname, newvalue)
              }

              if (currentStyle.fillPaint) { change(target, 'fill', currentStyle.fillPaint) }
              if (currentStyle.fillOpacity) { change(target, 'fill-opacity', currentStyle.fillOpacity) }
              if (currentStyle.strokePaint) { change(target, 'stroke', currentStyle.strokePaint) }
              if (currentStyle.strokeOpacity) { change(target, 'stroke-opacity', currentStyle.strokeOpacity) }
              if (currentStyle.strokeWidth) { change(target, 'stroke-width', currentStyle.strokeWidth) }
              if (currentStyle.opacity) { change(target, 'opacity', currentStyle.opacity) }
              if (currentStyle.strokeLinecap) { change(target, 'stroke-linecap', currentStyle.strokeLinecap) }
              if (currentStyle.strokeLinejoin) { change(target, 'stroke-linejoin', currentStyle.strokeLinejoin) }

              const applyDash = (name, value) => {
                change(target, name, value)
                // CSS can override presentation attributes. Save the original
                // style just once if both the pattern and the offset change.
                if (dashStyle(target, name) !== value) {
                  if (!('style' in changes)) changes.style = target.getAttribute('style')
                  target.style.setProperty(name, value, target.style.getPropertyPriority(name))
                  if (dashStyle(target, name) !== value) target.style.setProperty(name, value, 'important')
                }
              }

              if (currentStyle.strokeDashArray && currentStyle.strokeDashArray !== 'none') {
                applyDash('stroke-dasharray', currentStyle.strokeDashArray)
                if (currentStyle.strokeDashOffset !== dashStyle(target, 'stroke-dashoffset')) {
                  applyDash('stroke-dashoffset', currentStyle.strokeDashOffset)
                }
              } else {
                if (target.hasAttribute('stroke-dasharray')) {
                  changes['stroke-dasharray'] = target.getAttribute('stroke-dasharray')
                  target.removeAttribute('stroke-dasharray')
                }
                if (dashStyle(target, 'stroke-dasharray') !== 'none') {
                  applyDash('stroke-dasharray', 'none')
                }
              }

              const limit = currentStyle.miterLimit
              const miterLimit = () => getDrawnStyle(target, 'stroke-miterlimit')
              if (limit && limit !== miterLimit()) {
                change(target, 'stroke-miterlimit', limit)
                if (miterLimit() !== limit) {
                  // A dash override may already have saved the original style.
                  if (!('style' in changes)) changes.style = target.getAttribute('style')
                  target.style.setProperty('stroke-miterlimit', limit, 'important')
                }
              }

              // The shape can have the picked style already
              if (Object.keys(changes).every(name => target.getAttribute(name) === changes[name])) return

              addToHistory(new ChangeElementCommand(target, changes))
              // Updates the Undo button and the color of arrowheads
              svgCanvas.call('changed', [target])
            } else {
              getStyle({ elems: [target] })
            }
          }
        }
      }
    }
  }
}
