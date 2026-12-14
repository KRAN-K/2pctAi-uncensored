import { describe, it, expect } from 'vitest'
import { cleanToolUrl, BUILT_IN_TOOLS } from '../toolbox'

describe('toolbox addresses', () => {
  it('takes web addresses and nothing else', () => {
    expect(cleanToolUrl(' https://pi.example.com:8443/studio ')).toBe('https://pi.example.com:8443/studio')
    expect(cleanToolUrl('http://192.168.1.5:8080/')).toBe('http://192.168.1.5:8080/')
    for (const bad of ['', 'studio', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.example.com']) {
      expect(cleanToolUrl(bad)).toBeNull()
    }
  })
  it('ships Apktool Studio without an address baked in', () => {
    const t = BUILT_IN_TOOLS.find((x) => x.id === 'apktool-studio')
    expect(t).toBeTruthy()
    expect(t!.example).toContain('your-pi')
    expect(JSON.stringify(BUILT_IN_TOOLS)).not.toMatch(/tail[0-9a-f]+\.ts\.net/)
  })
})
