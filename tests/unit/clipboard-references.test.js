import { getElementReferences, getJsonReferences, remapCopiedStyleUrls, remapJsonReferences, remapStyleSelectors } from '../../packages/svgcanvas/core/clipboard.js'

describe('local clipboard references', () => {
  it('scopes only remapped paint rules, preserving selector-list specificity and conditional rules', () => {
    const scope = ':where(#copy, #copy *)'
    const css = '@media screen { /* a */ .tile:is(.a, .b) /* b */, g > rect::before { fill: url(#ink); } ' +
      'rect { stroke: url(#external); } } @keyframes paint { to { fill: url(#ink); } }'
    expect(remapCopiedStyleUrls(css, new Map([['ink', 'paint']]), ['copy'])).toBe(
      '@media screen { /* a */ .tile:is(.a, .b)' + scope + ' /* b */, g > rect' + scope +
      '::before { fill: url(#paint); } rect { stroke: url(#external); } } @keyframes paint { to { fill: url(#ink); } }'
    )
  })

  it('keeps selectors for both the editable original and its definition copy', () => {
    const ids = new Map([['tile', new Set(['tile', 'copy'])]])
    const css = '#tile, use[xlink|href="#tile"] { fill: #fff }'
    expect(remapStyleSelectors(css, ids, ids, ids)).toBe(
      ':is(#tile, #copy), use:is([xlink|href="#tile"], [xlink|href="#copy"]) { fill: #fff }'
    )
  })

  it('remaps each copied accessibility ID once and keeps external labels and whitespace', () => {
    const attr = {
      'aria-labelledby': 'first  second shared',
      'aria-describedby': 'shared\tfirst',
      'aria-label': 'first second'
    }
    remapJsonReferences([{ element: 'g', attr }], new Map([['first', 'second'], ['second', 'third']]))
    expect(attr['aria-labelledby']).toBe('second  third shared')
    expect(attr['aria-describedby']).toBe('shared\tsecond')
    expect(attr['aria-label']).toBe('first second')
  })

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

  it('counts the filter target of a percent-encoded URL without decoding twice', () => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    rect.setAttribute('filter', 'url(#badge%5Fblur)')
    expect(getElementReferences(rect).has('badge_blur')).toBe(true)
    rect.setAttribute('filter', 'url(#badge%255Fblur)')
    const refs = getElementReferences(rect)
    expect(refs.has('badge%5Fblur')).toBe(true)
    expect(refs.has('badge_blur')).toBe(false)
  })

  it('keeps both spellings of UTF-8 filter IDs and leaves invalid escapes literal', () => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    rect.setAttribute('filter', 'url(#caf%C3%A9_blur) url(#bad%C3%28) url(#next)')
    expect([...getElementReferences(rect).keys()]).toEqual(['caf%C3%A9_blur', 'café_blur', 'bad%C3%28', 'next'])
    rect.setAttribute('filter', 'url(#caf%25C3%25A9_blur)')
    expect([...getElementReferences(rect).keys()]).toEqual(['caf%25C3%25A9_blur', 'caf%C3%A9_blur'])
  })

  it('leaves malformed and external references alone', () => {
    const style = 'fill: url(#paint(1)); stroke: url("other.svg#paint(1)"); marker-end: url("#tip\')'
    const root = { element: 'path', attr: { style } }
    expect(getJsonReferences(root).size).toBe(0)
    remapJsonReferences([root], new Map([['paint(1)', 'ink'], ['tip', 'start']]))
    expect(root.attr.style).toBe(style)
  })

  it('decodes a pasted URL once without changing a literal ID or a shared reference', () => {
    const attr = { fill: 'url(#ink%5Ffill)', 'aria-labelledby': 'ink%5Ffill' }
    const sheet = { element: 'style', children: ['rect { clip-path: url("#cut%255Fout"); stroke: url(#shared%255Fpaint) }'] }
    const ids = new Map([['ink_fill', 'paint'], ['ink%5Ffill', 'label'], ['cut_out', 'wrong'], ['cut%5Fout', 'clip'], ['shared%5Fpaint', 'shared%5Fpaint']])
    remapJsonReferences([{ element: 'rect', attr }, sheet], ids)
    expect(attr.fill).toBe('url(#paint)')
    expect(attr['aria-labelledby']).toBe('label')
    expect(sheet.children[0]).toBe('rect { clip-path: url("#clip"); stroke: url(#shared%255Fpaint) }')
  })

  it('leaves URL-shaped labels, CSS strings and comments alone', () => {
    const label = 'url("#paint(1)")'
    const css = `content: '${label}'; /* stroke: ${label} */ fill: url(#ink)`
    const attr = { 'aria-label': label, 'data-note': label, style: css }
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    for (const [key, value] of Object.entries(attr)) rect.setAttribute(key, value)
    const root = { element: 'rect', attr }
    const sheet = { element: 'style', children: [`rect { ${css} }`] }
    expect([...getElementReferences(rect).keys()]).toEqual(['ink'])
    expect([...getJsonReferences(root).keys()]).toEqual(['ink'])
    expect([...getJsonReferences(sheet).keys()]).toEqual(['ink'])
    remapJsonReferences([root, sheet], new Map([['paint(1)', 'wrong'], ['ink', 'copy']]))
    expect(root.attr['aria-label']).toBe(label)
    expect(root.attr['data-note']).toBe(label)
    expect(root.attr.style).toBe(css.replace('#ink', '#copy'))
    expect(sheet.children[0]).toBe(`rect { ${css.replace('#ink', '#copy')} }`)
  })

  it('remaps stylesheet selectors without touching colors, comments, attributes or quoted braces', () => {
    const css = '@media screen { /* #fff { } */ #logo > #fff, #a\\.b[data-name="#fff"] { fill: #fff; content: "{ #logo }"; stroke: url(#ink) } }'
    const sheet = { element: 'style', children: [css] }
    remapJsonReferences([sheet], new Map([['logo', 'copy'], ['fff', 'rect'], ['a.b', 'dot'], ['ink', 'paint']]))
    expect(sheet.children[0]).toBe(css.replace('#logo > #fff, #a\\.b', '#copy > #rect, #dot').replace('#ink', '#paint'))
  })

  it('handles split escaped selectors and scope roots while keeping at-rule colors', () => {
    const sheet = {
      element: 'style',
      children: ['/* color */ @supports (color: #fff) { @scope (#root) { #\\3', '1 23, #caf\\e9  { fill: #fff } } }']
    }
    remapJsonReferences([sheet], new Map([['root', 'copy'], ['fff', 'rect'], ['123', 'digits'], ['café', 'label']]))
    expect(sheet.children.join('')).toBe('/* color */ @supports (color: #fff) { @scope (#copy) { #digits, #label { fill: #fff } } }')
  })
  it('updates exact id and local href selectors only', () => {
    const css = 'a[href = \'#stop\'] > [id="box"], [href="file.svg#stop"], [href$="#stop"], [data-name="#stop"] { fill: #fff }'
    const sheet = { element: 'style', children: [css] }
    remapJsonReferences([sheet], new Map([['stop', 'station'], ['box', 'tile']]))
    expect(sheet.children[0]).toBe(css.replace('#stop', '#station').replace('box', 'tile'))
  })
})
