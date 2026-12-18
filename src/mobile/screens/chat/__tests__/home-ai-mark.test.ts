import { describe, it, expect } from 'vitest'
import { chatModelLabel, isHomeAiModel } from '../parts/model-name'

describe('Pi models wear a star', () => {
  it('marks only models of the Home AI', () => {
    expect(isHomeAiModel('openai-home-ai::huihui_ai/qwen3-abliterated:4b')).toBe(true)
    expect(isHomeAiModel('openai-groq::llama')).toBe(false)
    expect(isHomeAiModel(null)).toBe(false)
  })
  it('puts the star in front of the name and keeps the name', () => {
    const label = chatModelLabel([], 'openai-home-ai::huihui_ai/qwen3-abliterated:4b')
    expect(label.startsWith('* ')).toBe(true)
    expect(label).toContain('qwen3-abliterated')
  })
  it('leaves other models alone', () => {
    expect(chatModelLabel([], 'openai-groq::llama').startsWith('*')).toBe(false)
  })
})
