// Kept for consumers of this historical module. Native buttons provide
// keyboard activation and focus handling without a UI library.
export default class SePlainBorderButton extends HTMLElement {
  constructor () {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = '<button type="button" part="button"><slot></slot></button>'
  }
}
