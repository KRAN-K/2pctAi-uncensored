/**
 * The update hint of the open Android package: it reads the rolling phone
 * release (`android-latest`) of this app's own repository.
 *
 * Run: npx vitest run src/mobile/lib/__tests__/app-update.test.ts
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.hoisted(() => vi.fn())
vi.mock('../../../api/backend', () => ({ backendCall: call }))

import { __resetAppUpdateForTests, checkDue, checkForUpdate, isNewerBuild, readRelease, shownUpdate, updateHintOffered, UPDATE_EVERY_MS, useAppUpdate } from '../app-update'

// The real asset name the workflow publishes has the version baked in.
const url = 'https://github.com/KRAN-K/2pctAi-uncensored/releases/download/android-latest/2pctAi-v3.1.20-debug.apk'
const digest = `sha256:${'a'.repeat(64)}`
const COMMIT = '3e02eb5aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const release = (over: Record<string, unknown> = {}) => ({ tag: 'android-latest', body: `build: ${COMMIT}`, assets: [{ name: '2pctAi-v3.1.20-debug.apk', digest, url }], ...over })

beforeEach(() => {
  call.mockReset()
  __resetAppUpdateForTests()
})

describe('builds', () => {
  it('two commit ids are the same build when one starts with the other', () => {
    expect(isNewerBuild(COMMIT, COMMIT.slice(0, 7))).toBe(false)
    expect(isNewerBuild(COMMIT.slice(0, 12), COMMIT)).toBe(false)
    expect(isNewerBuild(COMMIT, '1234567')).toBe(true)
  })
  it('a build that does not know its commit is never told to update', () => {
    expect(isNewerBuild(COMMIT, '')).toBe(false)
    expect(isNewerBuild('', COMMIT)).toBe(false)
  })
})

describe('the answer of GitHub', () => {
  it('reads the build, the address and the checksum', () => {
    expect(readRelease(release())).toEqual({ version: COMMIT.slice(0, 7), build: COMMIT, url, sha256: 'a'.repeat(64) })
  })
  it('another release, no build note or no APK is no update', () => {
    expect(readRelease(release({ tag: 'v3.1.14' }))).toBeNull()
    expect(readRelease(release({ body: 'nothing here' }))).toBeNull()
    expect(readRelease(release({ assets: [] }))).toBeNull()
    expect(readRelease(null)).toBeNull()
  })
  it('an APK at any other address is refused', () => {
    expect(readRelease(release({ assets: [{ name: '2pctAi-v3.1.20-debug.apk', digest, url: 'https://example.com/2pctAi-v3.1.20-debug.apk' }] }))).toBeNull()
    expect(readRelease(release({ assets: [{ name: '2pctAi-v3.1.20-debug.apk', digest, url: url.replace('KRAN-K', 'Someone') }] }))).toBeNull()
  })
  it('also matches the older, version-less asset name', () => {
    const oldUrl = 'https://github.com/KRAN-K/2pctAi-uncensored/releases/download/android-latest/2pctAi-debug.apk'
    expect(readRelease(release({ assets: [{ name: '2pctAi-debug.apk', digest, url: oldUrl }] }))?.url).toBe(oldUrl)
  })
})

describe('who gets it and how often', () => {
  it('only the open package on Android', () => {
    expect(updateHintOffered('open', 'android')).toBe(true)
    expect(updateHintOffered('play', 'android')).toBe(false)
    expect(updateHintOffered('appstore', 'ios')).toBe(false)
    expect(updateHintOffered('open', 'ios')).toBe(false)
  })
  it('at most once a day, unless forced', async () => {
    call.mockResolvedValue(release())
    const t = 1_800_000_000_000
    await checkForUpdate(t)
    await checkForUpdate(t + UPDATE_EVERY_MS - 1)
    expect(call).toHaveBeenCalledTimes(1)
    await checkForUpdate(t + UPDATE_EVERY_MS - 1, true)
    expect(call).toHaveBeenCalledTimes(2)
    await checkForUpdate(t + 2 * UPDATE_EVERY_MS)
    expect(call).toHaveBeenCalledTimes(3)
    expect(call).toHaveBeenCalledWith('app_latest_release')
    expect(checkDue(t, t - 1)).toBe(true)
  })
  it('a failed check is asked again and keeps what was known', async () => {
    call.mockRejectedValueOnce(new Error('offline'))
    await checkForUpdate(1000)
    expect(useAppUpdate.getState().checkedAt).toBe(0)
    call.mockResolvedValueOnce(release())
    await checkForUpdate(2000)
    expect(useAppUpdate.getState().latest?.build).toBe(COMMIT)
  })
  it('a stored update is gone once it is installed', () => {
    const u = { version: COMMIT.slice(0, 7), build: COMMIT, url, sha256: null }
    expect(shownUpdate(u, '1234567')).toBe(u)
    expect(shownUpdate(u, COMMIT.slice(0, 7))).toBeNull()
  })
})
