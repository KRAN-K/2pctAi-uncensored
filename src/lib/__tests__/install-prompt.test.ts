import { describe, it, expect } from 'vitest'
import { installKind } from '../install-prompt'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'

describe('home screen shortcut', () => {
  it('tells an iPhone to use Share, Add to Home Screen', () => {
    expect(installKind(IPHONE, false)).toBe('ios')
  })
  it('falls back to the Chrome menu on Android when no install offer came', () => {
    expect(installKind(ANDROID, false)).toBe('android-menu')
  })
  it('says nothing to do when already opened from the home screen', () => {
    expect(installKind(IPHONE, true)).toBe('installed')
  })
  it('gives desktop a general note', () => {
    expect(installKind('Mozilla/5.0 (Windows NT 10.0) Chrome/120', false)).toBe('other')
  })
})

describe('the website build is installable', () => {
  it('writes a standalone manifest under the base path and adds the tags once', async () => {
    // @ts-expect-error plain .mjs build script, no types
    const { manifestFor, patchIndex } = await import('../../../scripts/aibeta-pwa.mjs')
    const m = manifestFor('/AiBeta/')
    expect(m.display).toBe('standalone')
    expect(m.start_url).toBe('/AiBeta/')
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
    const once = patchIndex('<html><head></head></html>', '/AiBeta/')
    expect(once).toContain('href="/AiBeta/manifest.webmanifest"')
    expect(once).toContain('apple-mobile-web-app-capable')
    expect(patchIndex(once, '/AiBeta/')).toBe(once)
  })
})
