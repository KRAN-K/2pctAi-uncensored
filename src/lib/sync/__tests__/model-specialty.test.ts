import { describe, expect, it } from 'vitest'
import { modelNote } from '../model-specialty'

describe('modelNote', () => {
  it('tags a coder model as Code and Uncensored', () => {
    const n = modelNote('huihui_ai/qwen2.5-coder-abliterate:14b', '14.8B')
    expect(n.tags).toEqual(['Code', 'Uncensored'])
    expect(n.blurb).toContain('code')
  })
  it('calls a small one faster', () => {
    expect(modelNote('huihui_ai/qwen2.5-coder-abliterate:7b', '7.6B').blurb).toContain('Faster')
  })
  it('falls back to Chat', () => {
    expect(modelNote('llama3.2:3b').tags).toEqual(['Chat'])
  })
})
