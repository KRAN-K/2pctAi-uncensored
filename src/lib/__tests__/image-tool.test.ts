import { describe, it, expect } from 'vitest'
import { runImageTool } from '../image-tool'
import { useSyncStore } from '../../stores/syncStore'

describe('image tool', () => {
  it('asks to sign in when there is no session', async () => {
    useSyncStore.setState({ token: '' })
    expect(await runImageTool({ prompt: 'a fox' })).toMatch(/sign in/i)
  })
  it('sends the known fields with the session token and returns a markdown image', async () => {
    useSyncStore.setState({ token: '2pct_s_test', serverUrl: 'https://ai.example' })
    let seen: { url: string; init: RequestInit } | null = null
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{"url":"https://ai.example/v1/image/a.jpg"}', { status: 200 }) }) as unknown as typeof fetch
    const out = await runImageTool({ prompt: 'a fox', style: 'Cinematic', evil: 'y' }, f)
    expect(out).toContain('![a fox](https://ai.example/v1/image/a.jpg)')
    expect(seen!.url).toBe('https://ai.example/v1/image/generate')
    expect(JSON.parse(seen!.init.body as string)).toEqual({ prompt: 'a fox', style: 'Cinematic' })
  })
  it('passes on the Pi error and rejects an empty prompt', async () => {
    useSyncStore.setState({ token: '2pct_s_test' })
    const f = (async () => new Response('{"detail":"The picture maker is not running on the Pi"}', { status: 503 })) as unknown as typeof fetch
    expect(await runImageTool({ prompt: 'x' }, f)).toMatch(/not running on the Pi/)
    expect(await runImageTool({ prompt: '  ' }, f)).toMatch(/prompt/)
  })
})
