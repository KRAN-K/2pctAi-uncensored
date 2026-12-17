import { describe, it, expect } from 'vitest'
import { runGithubTool } from '../github-tool'
import { useSyncStore } from '../../stores/syncStore'

describe('github tool', () => {
  it('asks to sign in when there is no session', async () => {
    useSyncStore.setState({ token: '' })
    expect(await runGithubTool({ action: 'list_repos' })).toMatch(/sign in/i)
  })
  it('sends only the known fields with the session token and returns the answer', async () => {
    useSyncStore.setState({ token: '2pct_s_test', serverUrl: 'https://ai.example' })
    let seen: { url: string; init: RequestInit } | null = null
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{"ok":true}', { status: 200 }) }) as unknown as typeof fetch
    const out = await runGithubTool({ action: 'list_runs', repo: 'KRAN-K/x', evil: 'y' }, f)
    expect(out).toBe('{"ok":true}')
    expect(seen!.url).toBe('https://ai.example/v1/github/run')
    expect(JSON.parse(seen!.init.body as string)).toEqual({ action: 'list_runs', repo: 'KRAN-K/x' })
  })
  it('explains a Pi without a token file and an unknown action', async () => {
    useSyncStore.setState({ token: '2pct_s_test' })
    const f = (async () => new Response('{"detail":"x"}', { status: 503 })) as unknown as typeof fetch
    expect(await runGithubTool({ action: 'list_repos' }, f)).toMatch(/not set up on the Pi/)
    expect(await runGithubTool({ action: 'delete_repo' }, f)).toMatch(/unknown action/)
  })
})
