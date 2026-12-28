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
    let hiddenLayers = new Set()
    // Layers that Layer View has hidden itself and that weren't shown since
    const hiddenByView = new Set()
    // The drawing that these layers belong to
    let content = null

    const getLayers = () => {
      const drawing = svgCanvas.getCurrentDrawing()
      return Array.from({ length: drawing.getNumLayers() }, (_, i) => {
        const name = drawing.getLayerName(i)
        return { name, group: drawing.getLayerByName(name), visible: drawing.getLayerVisibility(name) }
      })
    }

    const setLayerView = (on) => {
      if (on) {
        content = svgCanvas.getSvgContent()
        hiddenLayers = new Set(getLayers()
          .filter(({ group, visible }) => !visible && !hiddenByView.has(group))
          .map(({ group }) => group))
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
      const on = $id('tool_layerView').pressed
      for (const { name, group, visible } of getLayers()) {
        const show = name === curLayer || (!on && !hiddenLayers.has(group))
        if (visible && !show) hiddenByView.add(group)
        if (show) hiddenByView.delete(group)
        drawing.setLayerVisibility(name, show)
      }
      if (!on) hiddenByView.clear()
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
          // Another drawing was opened, which has its own hidden layers
          if (content !== svgCanvas.getSvgContent()) {
            hiddenByView.clear()
            setLayerView(true)
          }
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
        for (const { group, visible } of getLayers()) {
          if (visible) hiddenByView.delete(group)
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
