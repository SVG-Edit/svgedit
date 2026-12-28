/**
 * @file ext-layer_view.js
 *
 * @license MIT
 *
 *
 */

const name = 'layer_view'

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
  async init (_S) {
    const svgEditor = this
    const { svgCanvas } = svgEditor
    const { $id, $click } = svgCanvas
    await loadExtensionTranslation(svgEditor)

    // Layers that were hidden before Layer View was switched on
    let hiddenLayers = []

    const setLayerView = (on) => {
      if (on) {
        const drawing = svgCanvas.getCurrentDrawing()
        const names = Array.from({ length: drawing.getNumLayers() }, (_, i) => drawing.getLayerName(i))
        hiddenLayers = names.filter(name => !drawing.getLayerVisibility(name))
      }
      $id('tool_layerView').pressed = on
    }

    const clickLayerView = (e) => {
      setLayerView(!$id('tool_layerView').pressed)
      updateLayerView(e)
    }

    const updateLayerView = (e) => {
      const drawing = svgCanvas.getCurrentDrawing()
      const curLayer = drawing.getCurrentLayerName()
      let layer = drawing.getNumLayers()
      while (layer--) {
        const name = drawing.getLayerName(layer)
        const visible = name === curLayer ||
          (!$id('tool_layerView').pressed && !hiddenLayers.includes(name))
        drawing.setLayerVisibility(name, visible)
      }
      $id('layerlist').querySelectorAll('tr.layer').forEach(
        function (el) {
          const name = el.querySelector('.layername, .lockedname').textContent
          el.querySelector('td.layervis').classList.toggle('layerinvis', !drawing.getLayerVisibility(name))
        }
      )
    }

    return {
      name: svgEditor.i18next.t(`${name}:name`),
      // The callback should be used to load the DOM with the appropriate UI items
      layersChanged () {
        if ($id('tool_layerView').pressed) {
          updateLayerView()
        } if (svgEditor.configObj.curConfig.layerView) {
          svgEditor.configObj.curConfig.layerView = false
          setLayerView(true)
          updateLayerView()
        }
      },
      layerVisChanged () {
        if ($id('tool_layerView').pressed) {
          $id('tool_layerView').pressed = !$id('tool_layerView').pressed
        }
      },
      callback () {
        const buttonTemplate = document.createElement('template')
        const title = `${name}:buttons.0.title`
        const key = `${name}:buttons.0.key`
        buttonTemplate.innerHTML = `
      <se-button id="tool_layerView" title="${title}" shortcut="${key}" src="layer_view.svg"></se-button>`
        $id('editor_panel').append(buttonTemplate.content.cloneNode(true))
        $click($id('tool_layerView'), clickLayerView.bind(this))
      }
    }
  }
}
