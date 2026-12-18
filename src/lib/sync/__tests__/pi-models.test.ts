import { describe, it, expect } from 'vitest'
import { fetchPiModels } from '../pi-models'

describe('models installed on the Pi', () => {
  it('asks the gateway with the session token and returns the list', async () => {
    let url = ''
    let auth = ''
    const f = (async (u: string, init: RequestInit) => {
      url = u
      auth = String((init.headers as Record<string, string>).Authorization)
      return new Response(JSON.stringify({ models: [{ name: 'qwen3:8b', size: 5, modified: '', family: 'qwen3', parameters: '8B', quantization: 'Q4' }] }))
    }) as unknown as typeof fetch
    const got = await fetchPiModels('https://ai.2pct.app/', '2pct_s_x', f)
    expect(url).toBe('https://ai.2pct.app/v1/ai/installed')
    expect(auth).toBe('Bearer 2pct_s_x')
    expect(got[0].name).toBe('qwen3:8b')
  })
  it('turns 502 and 401 into plain sentences', async () => {
    const st = (n: number) => (async () => new Response('{}', { status: n })) as unknown as typeof fetch
    await expect(fetchPiModels('https://x', 't', st(502))).rejects.toThrow(/not answering/)
    await expect(fetchPiModels('https://x', 't', st(401))).rejects.toThrow(/Sign in again/)
  })
})
