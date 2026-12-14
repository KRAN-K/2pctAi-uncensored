import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseSkillMd, SKILL_BODY_MAX } from '../../stores/skillStore'

const root = new URL('../../../', import.meta.url)
const md = readFileSync(new URL('docs/skills/android-apk-build/SKILL.md', root), 'utf8')
const tpl = readFileSync(new URL('templates/android-apk-release.yml', root), 'utf8')

describe('android-apk-build skill', () => {
  it('imports as a valid skill within the size limit', () => {
    const s = parseSkillMd(md)
    expect(s?.name).toBe('android-apk-build')
    expect(md.length).toBeLessThan(SKILL_BODY_MAX)
  })
  it('carries the workflow template verbatim, so the two cannot drift apart', () => {
    expect(md).toContain(tpl.trim())
  })
  it('the workflow publishes a release with a stable file name and can write to it', () => {
    expect(tpl).toContain('contents: write')
    expect(tpl).toContain('app-debug.apk')
    expect(tpl).toContain('gh release create')
  })
})
