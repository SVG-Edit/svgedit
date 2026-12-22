// http://ross.posterous.com/2008/08/19/iphone-touch-events-in-javascript/
const sendMouseEvent = (type, first) => {
  const { screenX, screenY, clientX, clientY } = first
  const simulatedEvent = new MouseEvent(type, {
    // Event interface
    bubbles: true,
    cancelable: true,
    // UIEvent interface
    view: window,
    detail: 1, // click count
    // MouseEvent interface (customized)
    screenX,
    screenY,
    clientX,
    clientY,
    // MouseEvent interface (defaults) - these could be removed
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    button: 0, // main button (usually left)
    relatedTarget: null
  })
  first.target.dispatchEvent(simulatedEvent)
}

export const init = (svgCanvas) => {
  let activeTouch
  const touchHandler = ev => {
    const { changedTouches, touches } = ev
    // A second finger can arrive in a separate touchstart. Finish the
    // current drag at its last position and leave the pinch to the browser.
    if (touches?.length > 1 || changedTouches.length > 1) {
      if (activeTouch) sendMouseEvent('mouseup', activeTouch)
      activeTouch = null
      return
    }

    const touch = changedTouches[0]
    if (ev.type === 'touchstart') {
      activeTouch = touch
      sendMouseEvent('mousedown', touch)
      return
    }
    if (!activeTouch || touch.identifier !== activeTouch.identifier) return

    if (ev.type === 'touchmove') {
      ev.preventDefault()
      activeTouch = touch
      sendMouseEvent('mousemove', touch)
    } else {
      // Suppress the compatibility click on release, not at the start of
      // a gesture which may still become a pinch.
      if (ev.type === 'touchend') ev.preventDefault()
      sendMouseEvent('mouseup', ev.type === 'touchcancel' ? activeTouch : touch)
      activeTouch = null
    }
  }

  svgCanvas.svgroot.addEventListener('touchstart', touchHandler)
  svgCanvas.svgroot.addEventListener('touchmove', touchHandler)
  svgCanvas.svgroot.addEventListener('touchend', touchHandler)
  svgCanvas.svgroot.addEventListener('touchcancel', touchHandler)
}
