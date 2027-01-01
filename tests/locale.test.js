import { afterEach, describe, expect, test } from 'vitest'
import { putLocale, t } from '../src/editor/locale.js'

const goodLangs = ['en', 'fr', 'de']
const originalNavigator = {
  userLanguage: navigator.userLanguage,
  language: navigator.language
}

const setNavigatorProp = (prop, value) => {
  Object.defineProperty(navigator, prop, {
    value,
    configurable: true,
    writable: true
  })
}

const restoreNavigatorProp = (prop, value) => {
  if (value === undefined) {
    Reflect.deleteProperty(navigator, prop)
    return
  }
  setNavigatorProp(prop, value)
}

afterEach(() => {
  restoreNavigatorProp('userLanguage', originalNavigator.userLanguage)
  restoreNavigatorProp('language', originalNavigator.language)
})

describe('locale loader', () => {
  test('falls back to English when lang is not supported', async () => {
    const result = await putLocale('xx', goodLangs)
    expect(result.langParam).toBe('en')
    expect(t('common.ok')).toBe('OK')
  })

  test('loads explicit test locale bundle', async () => {
    const result = await putLocale('test', goodLangs)
    expect(result.langParam).toBe('test')
    expect(t('common.ok')).toBe('OK')
    expect(t('misc.powered_by')).toBe('Powered by')
  })

  test('shows English text for strings a language does not have yet', async () => {
    const { langParam, i18next } = await putLocale('de', goodLangs)
    expect(langParam).toBe('de')
    expect(t('tools.align_left')).toBe('Linksbündig ausrichten')
    expect(t('tools.align_distrib_horiz')).toBe('Distribute Horizontally')
    expect(t('notification.clipboardKeepBoth')).toBe('Keep both')
    expect(i18next.t('notification.clipboardDefsConflict', { ids: 'grad1' })).toContain('Conflicting IDs: grad1.')
  })

  test('uses navigator.userLanguage when available', async () => {
    setNavigatorProp('userLanguage', 'fr')
    setNavigatorProp('language', 'en-US')

    const result = await putLocale('', goodLangs)
    expect(result.langParam).toBe('fr')
    expect(t('common.ok')).toBe('OK')
  })

  test('uses navigator.language and still falls back to English for unsupported locale', async () => {
    Reflect.deleteProperty(navigator, 'userLanguage')
    setNavigatorProp('language', 'pt-BR')

    const result = await putLocale('', goodLangs)
    expect(result.langParam).toBe('en')
    expect(t('common.ok')).toBe('OK')
  })

  test('uses navigator.language with supported locale', async () => {
    Reflect.deleteProperty(navigator, 'userLanguage')
    setNavigatorProp('language', 'de')

    const result = await putLocale('', goodLangs)
    expect(result.langParam).toBe('de')
  })

  test('uses explicit lang parameter over navigator', async () => {
    setNavigatorProp('userLanguage', 'de')
    setNavigatorProp('language', 'de')

    const result = await putLocale('en', goodLangs)
    expect(result.langParam).toBe('en')
  })

  test('shows distinct Hindi actions and the conflicting IDs when pasting', async () => {
    const { i18next } = await putLocale('hi', ['en', 'hi'])
    expect(t('common.ok')).toBe('ठीक है')
    expect(t('tools.source_save')).toBe('सहेजें')
    const warning = i18next.t('notification.clipboardDefsConflict', { ids: 'grad1, grad2' })
    expect(warning).toBe('पेस्ट की जा रही सामग्री में इन आईडी की परिभाषाएँ अलग हैं: grad1, grad2। सभी के लिए एक विकल्प चुनें। मौजूदा परिभाषाएँ बदलने से इस ड्रॉइंग की आकृतियाँ भी बदल सकती हैं।')
    expect(t('notification.clipboardUseExisting')).toBe('मौजूदा का उपयोग करें')
    expect(t('notification.clipboardReplaceExisting')).toBe('मौजूदा को बदलें')
    expect(t('notification.clipboardKeepBoth')).toBe('दोनों रखें')
  })

  test('keeps the export format and SVG extension in Hindi save instructions', async () => {
    const { i18next } = await putLocale('hi', ['en', 'hi'])
    expect(i18next.t('notification.saveFromBrowser', { type: 'PNG' })).toBe('छवि को PNG फ़ाइल के रूप में सहेजने के लिए ब्राउज़र के फ़ाइल मेन्यू या राइट-क्लिक मेन्यू से “इस रूप में सहेजें…” चुनें।')
    expect(t('notification.source_dialog_note')).toBe('इस बॉक्स की सामग्री को कॉपी करके टेक्स्ट एडिटर में पेस्ट करें और फ़ाइल को .svg एक्सटेंशन के साथ सहेजें।')
  })

  test('shows French clipboard choices and centers on the right axis', async () => {
    const { i18next } = await putLocale('fr', goodLangs)
    expect(i18next.t('notification.clipboardDefsConflict', { ids: 'cercle7, motif2' })).toContain('Identifiants en conflit : cercle7, motif2.')
    expect(t('notification.clipboardUseExisting')).toBe('Utiliser les définitions existantes')
    expect(t('notification.clipboardReplaceExisting')).toBe('Remplacer les définitions existantes')
    expect(t('notification.clipboardKeepBoth')).toBe('Conserver les deux')
    expect(t('tools.align_center')).toBe('Centrer horizontalement')
    expect(t('tools.align_middle')).toBe('Centrer verticalement')
  })

  test('loads Korean when ko is in the allowed language list', async () => {
    const result = await putLocale('ko', ['en', 'ko'])
    expect(result.langParam).toBe('ko')
    expect(t('common.ok')).toBe('확인')
    expect(t('properties.stroke_width')).toBe('선 두께를 1씩 변경, Shift+클릭하면 0.1씩 변경')
  })

  test('loads Swedish when sv is in the allowed language list', async () => {
    const result = await putLocale('sv', ['en', 'sv'])
    expect(result.langParam).toBe('sv')
    expect(t('common.ok')).toBe('OK')
    expect(t('properties.stroke_width')).toBe('Ändra linjebredd med 1, Skift+klicka för att ändra med 0,1')
    expect(t('properties.linecap_butt')).toBe('Linjeände: rak')
    expect(t('notification.clipboardUseExisting')).toBe('Använd befintliga')
  })

  test('loads Brazilian Portuguese when pt-BR is in the allowed language list', async () => {
    const { langParam, i18next } = await putLocale('pt-BR', ['en', 'pt-BR'])
    expect(langParam).toBe('pt-BR')
    expect(t('tools.export_img')).toBe('Exportar')
    expect(t('config.jgraduate_linear_gradient')).toBe('Gradiente linear')
    expect(t('notification.clipboardKeepBoth')).toBe('Manter ambas')
    expect(i18next.t('notification.clipboardDefsConflict', { ids: 'grad1, grad2' })).toContain('IDs em conflito: grad1, grad2.')
  })

  test('provides zh-TW and zh-HK locales for all default extensions', async () => {
    const defaultExtensions = [
      'ext-connector',
      'ext-eyedropper',
      'ext-grid',
      'ext-layer_view',
      'ext-markers',
      'ext-opensave',
      'ext-image-trace',
      'ext-panning',
      'ext-polystar',
      'ext-shapes',
      'ext-storage'
    ]
    const keyPaths = (value, prefix = '') => Object.entries(value).flatMap(([key, val]) => {
      const path = prefix ? `${prefix}.${key}` : key
      return val && typeof val === 'object' ? keyPaths(val, path) : [path]
    })
    for (const ext of defaultExtensions) {
      const { default: en } = await import(`../src/editor/extensions/${ext}/locale/en.js`)
      for (const lang of ['zh-TW', 'zh-HK']) {
        const { default: loc } = await import(`../src/editor/extensions/${ext}/locale/${lang}.js`)
        expect(keyPaths(loc).sort()).toEqual(keyPaths(en).sort())
      }
    }
    const { default: opensaveTw } = await import('../src/editor/extensions/ext-opensave/locale/zh-TW.js')
    const { default: opensaveHk } = await import('../src/editor/extensions/ext-opensave/locale/zh-HK.js')
    expect(opensaveTw.opensave.open_image_doc).toBe('開啟 SVG')
    expect(opensaveHk.opensave.save_doc).toBe('儲存 SVG')
    const { default: layerTw } = await import('../src/editor/extensions/ext-layer_view/locale/zh-TW.js')
    expect(layerTw.buttons[0].key).toBe('Ctrl+Shift+L')
  })
})
