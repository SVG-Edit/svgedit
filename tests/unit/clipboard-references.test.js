import { getJsonReferences, remapJsonReferences } from '../../packages/svgcanvas/core/clipboard.js'

describe('local clipboard references', () => {
  it('collects and remaps each quoted ID without dropping parentheses or fallback paint', () => {
    const root = {
      element: 'path',
      attr: {
        fill: 'url( "#paint(1)" ) red',
        style: "marker-start: url('#tip(1)'); marker-end: url(#end)"
      }
    }
    expect([...getJsonReferences(root).keys()]).toEqual(['paint(1)', 'tip(1)', 'end'])
    remapJsonReferences([root], new Map([['paint(1)', 'ink'], ['tip(1)', 'start'], ['end', 'tail']]))
    expect(root.attr.fill).toBe('url( "#ink" ) red')
    expect(root.attr.style).toBe("marker-start: url('#start'); marker-end: url(#tail)")
  })

  it('leaves malformed and external references alone', () => {
    const style = 'fill: url(#paint(1)); stroke: url("other.svg#paint(1)"); marker-end: url("#tip\')'
    const root = { element: 'path', attr: { style } }
    expect(getJsonReferences(root).size).toBe(0)
    remapJsonReferences([root], new Map([['paint(1)', 'ink'], ['tip', 'start']]))
    expect(root.attr.style).toBe(style)
  })
})
