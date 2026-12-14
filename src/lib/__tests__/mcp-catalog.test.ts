import { describe, it, expect } from 'vitest'
import { PLUGIN_CATALOG } from '../mcp-catalog'

describe('plugin catalog', () => {
  it('has unique ids and names', () => {
    expect(new Set(PLUGIN_CATALOG.map((p) => p.id)).size).toBe(PLUGIN_CATALOG.length)
    expect(new Set(PLUGIN_CATALOG.map((p) => p.name)).size).toBe(PLUGIN_CATALOG.length)
  })
  it('every entry is complete for its transport', () => {
    for (const p of PLUGIN_CATALOG) {
      if (p.transport === 'http') expect(p.url).toMatch(/^https:\/\/\S+$/)
      else expect(p.command).toBeTruthy()
    }
  })
  it('lists the big ones the user asked for', () => {
    const ids = PLUGIN_CATALOG.map((p) => p.id)
    expect(ids).toEqual(expect.arrayContaining(['github', 'gmail', 'filesystem', 'fetch', 'search']))
  })
  it('Apktool Studio ships a placeholder address, never a real host', () => {
    const p = PLUGIN_CATALOG.find((x) => x.id === 'apktool-studio')
    expect(p?.url).toBe('https://your-studio-address/mcp')
    expect(p?.url).toMatch(/\/mcp$/)
  })
  it('never carries a secret value', () => {
    for (const p of PLUGIN_CATALOG) expect(JSON.stringify(p)).not.toMatch(/ghp_|github_pat_|AIza|sk-/)
  })
})
