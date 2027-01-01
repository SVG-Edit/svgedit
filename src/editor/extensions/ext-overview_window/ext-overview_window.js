/**
 * @file ext-overview_window.js
 *
 * @license MIT
 *
 * @copyright 2013 James Sacksteder
 *
 */
import { dragmove } from './dragmove/dragmove.js'

export default {
  name: 'overview_window',
  init () {
    const svgEditor = this
    const { $id, $click } = svgEditor.svgCanvas
    const { workarea } = svgEditor

    // Define and insert the base html element.
    const propsWindowHtml =
      '<div id="overview_window_content_pane" style="width:100%; word-wrap:break-word;  display:inline-block; margin-top:20px;">' +
        '<div id="overview_window_content" style="position:relative; padding-left:15px; top:0px;">' +
          '<div style="background-color:#A0A0A0; display:inline-block; position:relative;">' +
            '<svg id="overviewMiniView" style="display:block;" width="132" height="100" x="0" y="0" viewBox="0 0 4800 3600" ' +
                'xmlns="http://www.w3.org/2000/svg" ' +
                'xmlns:xlink="http://www.w3.org/1999/xlink">' +
              '<use x="0" y="0" href="#svgroot"> </use>' +
            '</svg>' +
            '<div id="overview_window_view_box" style="position:absolute; touch-action:none; cursor:move; z-index:5; background-color:rgba(255,0,102,0.3);">' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    $id('sidepanel_content').insertAdjacentHTML('beforeend', propsWindowHtml)

    const mini = $id('overviewMiniView')
    const box = $id('overview_window_view_box')
    const root = $id('svgroot')

    // The box and the miniature share a containing block. Use the scrollable
    // area for both directions so the edges meet even with scrollbars.
    const updateViewBox = () => {
      const { scrollWidth, scrollHeight, clientWidth, clientHeight, scrollLeft, scrollTop } = workarea
      if (!scrollWidth || !scrollHeight) return
      box.style.width = 100 * clientWidth / scrollWidth + '%'
      box.style.height = 100 * clientHeight / scrollHeight + '%'
      box.style.left = 100 * scrollLeft / scrollWidth + '%'
      box.style.top = 100 * scrollTop / scrollHeight + '%'
    }
    const updateViewDimensions = () => {
      const width = root.width.baseVal.value
      const height = root.height.baseVal.value
      if (!width || !height) return
      mini.setAttribute('viewBox', `0 0 ${width} ${height}`)
      mini.setAttribute('height', mini.width.baseVal.value * height / width)
      updateViewBox()
    }
    workarea.addEventListener('scroll', updateViewBox)
    new ResizeObserver(updateViewBox).observe(workarea)
    updateViewDimensions()

    // Let the browser clamp the scroll position. Refresh even when dragging
    // past an edge where the scroll position no longer changes.
    const pan = (x, y) => {
      workarea.scrollTo(x, y)
      updateViewBox()
    }
    const onDrag = () => {
      const bounds = mini.getBoundingClientRect()
      const view = box.getBoundingClientRect()
      pan(
        (view.left - bounds.left) * workarea.scrollWidth / bounds.width,
        (view.top - bounds.top) * workarea.scrollHeight / bounds.height
      )
    }
    dragmove(box, box, mini, null, null, onDrag)

    $click(mini, event => {
      const point = event.changedTouches?.[0] ?? event
      const bounds = mini.getBoundingClientRect()
      pan(
        (point.clientX - bounds.left) * workarea.scrollWidth / bounds.width - workarea.clientWidth / 2,
        (point.clientY - bounds.top) * workarea.scrollHeight / bounds.height - workarea.clientHeight / 2
      )
    })

    return {
      name: 'overview window',
      canvasUpdated: updateViewDimensions,
      workareaResized: updateViewBox
    }
  }
}
