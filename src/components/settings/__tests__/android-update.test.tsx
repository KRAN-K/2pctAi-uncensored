/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const openExternal = vi.fn(async (_url: string) => {})
vi.mock('../../../api/backend', () => ({ openExternal: (u: string) => openExternal(u) }))
vi.stubEnv('VITE_LU_BUILD_ID', 'aaaaaaa1111')

import { AndroidUpdate } from '../AndroidUpdate'
import { parseAndroidRelease, compareBuilds } from '../../../lib/android-update'

// The real asset name the workflow publishes has the version baked in
// (2pctAi-v3.1.20-debug.apk), not the plain "2pctAi-debug.apk".
const rel = (sha: string) => ({
  body: `build: ${sha}`,
  published_at: '2026-12-13T00:00:00Z',
  assets: [{ name: '2pctAi-v3.1.20-debug.apk', browser_download_url: 'https://github.com/KRAN-K/2pctAi-uncensored/releases/download/android-latest/2pctAi-v3.1.20-debug.apk' }],
})

describe('android update helpers', () => {
  it('reads the build and apk link, and refuses anything else', () => {
    expect(parseAndroidRelease(rel('bbbbbbb2222'))?.build).toBe('bbbbbbb2222')
    expect(parseAndroidRelease({ body: 'nothing', assets: [] })).toBeNull()
    expect(parseAndroidRelease({ body: 'build: abcdef1', assets: [{ name: '2pctAi-v3.1.20-debug.apk', browser_download_url: 'http://evil.example/x.apk' }] })).toBeNull()
    expect(parseAndroidRelease(null)).toBeNull()
  })
  it('also matches the older, version-less asset name', () => {
    expect(parseAndroidRelease({
      body: 'build: ccccccc3333',
      assets: [{ name: '2pctAi-debug.apk', browser_download_url: 'https://github.com/KRAN-K/2pctAi-uncensored/releases/download/android-latest/2pctAi-debug.apk' }],
    })?.apkUrl).toMatch(/2pctAi-debug\.apk$/)
  })
  it('compares builds by commit prefix', () => {
    expect(compareBuilds('abc1234', 'abc1234ffff')).toBe('current')
    expect(compareBuilds('abc1234', 'def5678')).toBe('newer')
    expect(compareBuilds('', 'def5678')).toBe('unknown')
  })
})

describe('AndroidUpdate', () => {
  beforeEach(() => { openExternal.mockClear() })
  it('says you are current, and offers the download only after a check', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => rel('aaaaaaa1111') })))
    render(<AndroidUpdate />)
    expect(screen.queryByText('Update Android app')).toBeNull()
    fireEvent.click(screen.getByText('Check for Android update'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/newest Android build/))
  })
  it('finds a newer build and opens the apk on a tap', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => rel('bbbbbbb2222') })))
    render(<AndroidUpdate />)
    fireEvent.click(screen.getByText('Check for Android update'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/newer Android build/))
    fireEvent.click(screen.getByText('Update Android app'))
    expect(openExternal).toHaveBeenCalledWith(expect.stringMatching(/2pctAi-v3\.1\.20-debug\.apk$/))
  })
  it('reports GitHub being unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    render(<AndroidUpdate />)
    fireEvent.click(screen.getByText('Check for Android update'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Could not reach GitHub/))
  })
})
