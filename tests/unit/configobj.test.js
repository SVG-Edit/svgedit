import ConfigObj, { regexEscape } from '../../src/editor/ConfigObj.js'

describe('ConfigObj', () => {
  const stubEditor = () => ({
    storage: {
      map: new Map(),
      getItem (k) { return this.map.get(k) },
      setItem (k, v) { this.map.set(k, v) }
    },
    loadFromDataURI: () => { stubEditor.loaded = 'data' },
    loadFromString: () => { stubEditor.loaded = 'string' },
    loadFromURL: () => { stubEditor.loaded = 'url' }
  })

  it('keeps defaults when preference cookies are missing or malformed', () => {
    const cfg = new ConfigObj({ ...stubEditor(), storage: null })
    cfg.curConfig.forceStorage = true
    document.cookie = 'svg-edit-bkgd_color=%23abc'
    try {
      cfg.loadContentAndPrefs()
      expect(cfg.defaultPrefs.lang).toBe('en')
      expect(cfg.defaultPrefs.bkgd_color).toBe('#abc')

      document.cookie = 'svg-edit-lang=%E0%A4'
      document.cookie = 'svg-edit-bkgd_color=%23def'
      cfg.loadContentAndPrefs()
      expect(cfg.defaultPrefs.lang).toBe('en')
      expect(cfg.defaultPrefs.bkgd_color).toBe('#def')
    } finally {
      document.cookie = 'svg-edit-lang=; Max-Age=0'
      document.cookie = 'svg-edit-bkgd_color=; Max-Age=0'
    }
  })

  it('restores an explicitly cleared background from an empty cookie', () => {
    const cfg = new ConfigObj({ ...stubEditor(), storage: null })
    cfg.curConfig.forceStorage = true
    cfg.defaultPrefs.bkgd_url = 'tracing.png'
    document.cookie = 'svg-edit-bkgd_url='
    try {
      cfg.loadContentAndPrefs()
      expect(cfg.defaultPrefs.bkgd_url).toBe('')
    } finally {
      document.cookie = 'svg-edit-bkgd_url=; Max-Age=0'
    }
  })

  it('escapes regex characters', () => {
    expect(regexEscape('a+b?')).toBe('a\\+b\\?')
  })

  it('merges defaults and respects allowInitialUserOverride', () => {
    const editor = stubEditor()
    const cfg = new ConfigObj(editor)
    cfg.setConfig({ gridSnapping: true, userExtensions: ['custom'] })
    cfg.setupCurConfig()

    expect(cfg.curConfig.gridSnapping).toBe(true)
    expect(cfg.curConfig.extensions).toContain('ext-grid')
    expect(cfg.curConfig.extensions.includes('custom') || cfg.curConfig.userExtensions.includes('custom')).toBe(true)

    cfg.setConfig({ lang: 'fr' }, { allowInitialUserOverride: true })
    expect(cfg.defaultPrefs.lang).toBe('fr')
  })

  it('retains unspecified paint and text defaults across partial configuration updates', () => {
    const cfg = new ConfigObj(stubEditor())
    cfg.setConfig({ initStroke: { color: '123456' }, initFill: { opacity: 0 }, text: { font_size: 18 } })
    cfg.setConfig({ initStroke: { opacity: 0.5 } })
    cfg.setupCurConfig()

    expect(cfg.curConfig.initStroke).toEqual({ color: '123456', opacity: 0.5, width: 5 })
    expect(cfg.curConfig.initFill).toEqual({ color: 'FF0000', opacity: 0 })
    expect(cfg.curConfig.text).toEqual({ font_size: 18, font_family: 'Serif', stroke_width: 0 })
    expect(cfg.defaultConfig.initStroke.color).toBe('000000')
  })

  it('keeps explicit extensions after defaults without loading duplicates', () => {
    const cfg = new ConfigObj(stubEditor())
    cfg.setConfig({ extensions: ['ext-helloworld', 'ext-grid'] })
    cfg.setupCurConfig()
    cfg.setupCurConfig()
    expect(cfg.curConfig.extensions).toEqual([...cfg.defaultExtensions, 'ext-helloworld'])
  })

  it('loads only the requested extensions when defaults are disabled', () => {
    const cfg = new ConfigObj(stubEditor())
    cfg.setConfig({ noDefaultExtensions: true, extensions: ['ext-helloworld'] })
    cfg.setupCurConfig()
    expect(cfg.curConfig.extensions).toEqual(['ext-helloworld'])
  })

  it('respects the extension lock for URL overrides', () => {
    const cfg = new ConfigObj(stubEditor())
    cfg.setConfig({ lockExtensions: true, extensions: ['ext-helloworld'] })
    cfg.setConfig({ extensions: ['ext-overview_window'] }, { overwrite: false })
    cfg.setupCurConfig()
    expect(cfg.curConfig.extensions).toEqual([...cfg.defaultExtensions, 'ext-helloworld'])
  })

  it('prefers existing values when overwrite is false', () => {
    const editor = stubEditor()
    const cfg = new ConfigObj(editor)
    cfg.curConfig.preventAllURLConfig = true
    cfg.curPrefs.lang = 'es'

    cfg.setConfig({ lang: 'de', gridColor: '#fff', extensions: ['x'] }, { overwrite: false })
    expect(cfg.curPrefs.lang).toBe('es')
    expect(cfg.curConfig.gridColor).toBeUndefined()
    expect(cfg.curConfig.extensions).toEqual([])
  })

  it('reads true and false from the URL as booleans', () => {
    const cfg = new ConfigObj(stubEditor())
    window.history.replaceState(null, '', '?showRulers=false&gridSnapping=false&noDefaultExtensions=false&showGrid=true')
    try {
      cfg.loadFromURL()
    } finally {
      window.history.replaceState(null, '', window.location.pathname)
    }
    expect(cfg.curConfig.showRulers).toBe(false)
    expect(cfg.curConfig.gridSnapping).toBe(false)
    expect(cfg.curConfig.showGrid).toBe(true)
    expect(cfg.curConfig.extensions).toEqual(cfg.defaultExtensions)
  })
})
