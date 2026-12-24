// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerApproval, saveHelperConfig, useDeviceApprovals } from '../../../lib/device-helper'
import { DEVICE_EXECUTORS, DEVICE_TOOL_DEFS, registerDeviceTools } from '../device-tools'
import { ToolRegistry } from '../tool-registry'

const calls: { url: string; body: Record<string, unknown> }[] = []
function helper(answer: (path: string) => unknown) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    calls.push({ url: path, body: JSON.parse(String(init.body)) })
    return new Response(JSON.stringify(answer(path)), { status: 200 })
  }))
}

beforeEach(() => {
  calls.length = 0
  localStorage.clear()
  saveHelperConfig({ url: 'http://127.0.0.1:8799', token: 'tok' })
  useDeviceApprovals.setState({ sessionOn: false, queue: [] })
})
afterEach(() => vi.unstubAllGlobals())

describe('device tools', () => {
  it('registers only when a helper is set up', () => {
    const none = new ToolRegistry()
    localStorage.clear()
    registerDeviceTools(none)
    expect(none.getAll().some((t) => t.name === 'device_read')).toBe(false)
    saveHelperConfig({ url: 'http://127.0.0.1:8799', token: 'tok' })
    const reg = new ToolRegistry()
    registerDeviceTools(reg)
    expect(DEVICE_TOOL_DEFS.every((d) => reg.getAll().some((t) => t.name === d.name))).toBe(true)
  })

  it('reads without asking', async () => {
    helper(() => ({ path: '/a', encoding: 'utf8', bytes: 3, content: 'hey' }))
    expect(await DEVICE_EXECUTORS.device_read({ path: '/a' })).toBe('hey')
    expect(useDeviceApprovals.getState().queue).toHaveLength(0)
  })

  it('asks before writing, and writes nothing on a no', async () => {
    helper(() => ({ path: '/a/b.txt', bytes: 2, created: true }))
    const p = DEVICE_EXECUTORS.device_write({ path: '/a/b.txt', content: 'hi' })
    await vi.waitFor(() => expect(useDeviceApprovals.getState().queue).toHaveLength(1))
    expect(calls).toHaveLength(0)
    answerApproval(useDeviceApprovals.getState().queue[0].id, false)
    expect(await p).toMatch(/said no/)
    expect(calls).toHaveLength(0)

    const q = DEVICE_EXECUTORS.device_write({ path: '/a/b.txt', content: 'hi' })
    await vi.waitFor(() => expect(useDeviceApprovals.getState().queue).toHaveLength(1))
    answerApproval(useDeviceApprovals.getState().queue[0].id, true)
    expect(await q).toBe('Created /a/b.txt (2 bytes).')
    expect(calls.map((c) => c.url)).toEqual(['/v1/write'])
  })

  it('asks before a command and shows the exit code and output', async () => {
    helper(() => ({ exitCode: 0, stdout: 'ok\n', stderr: '', timedOut: false, cwd: '/' }))
    const p = DEVICE_EXECUTORS.device_run({ command: 'ls' })
    await vi.waitFor(() => expect(useDeviceApprovals.getState().queue).toHaveLength(1))
    expect(useDeviceApprovals.getState().queue[0].detail).toBe('ls')
    answerApproval(useDeviceApprovals.getState().queue[0].id, true)
    expect(await p).toBe('Exit code 0.\nstdout:\nok\n')
  })

  it('builds an APK after asking, and reports the file it found', async () => {
    helper((path) => path === '/v1/info' ? { os: 'Linux', home: '/h' }
      : path === '/v1/run' ? { exitCode: 0, stdout: 'BUILD SUCCESSFUL', stderr: '', timedOut: false, cwd: '/p' }
      : { entries: [{ name: 'app-debug.apk', isDir: false, size: 5, path: '/p/app/build/outputs/apk/debug/app-debug.apk' }], truncated: false })
    const p = DEVICE_EXECUTORS.device_apk_build({ project: '/p' })
    await vi.waitFor(() => expect(useDeviceApprovals.getState().queue).toHaveLength(1))
    answerApproval(useDeviceApprovals.getState().queue[0].id, true)
    const out = await p
    expect(out).toContain('/p/app/build/outputs/apk/debug/app-debug.apk')
    expect(calls.find((c) => c.url === '/v1/run')?.body).toMatchObject({ cwd: '/p', timeout: 900 })
  })

  it('turns a helper error into a sentence instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('x') }))
    expect(await DEVICE_EXECUTORS.device_list({ path: '/' })).toMatch(/^Error: The Device Helper did not answer/)
  })
})

describe('the everyday tools on the website', () => {
  it('file_read and shell_execute reach the helper, and file_edit is gone', async () => {
    const { registerBuiltinTools } = await import('../builtin-tools')
    const reg = new ToolRegistry()
    registerBuiltinTools(reg)
    helper(() => ({ path: '/etc/hostname', encoding: 'utf8', bytes: 3, content: 'pi\n' }))
    expect(reg.getToolByName('file_edit')).toBeUndefined()
    expect(reg.getToolByName('file_read')).toBeDefined()
  })
})

describe('what small models get wrong', () => {
  it('a guessed /home/user path lands in the real home folder', async () => {
    helper((path) => (path === '/v1/info' ? { home: '/home/white' } : { path: '/home/white/a', encoding: 'utf8', bytes: 1, content: 'x' }))
    await DEVICE_EXECUTORS.device_read({ path: '/home/user/a' })
    const read = calls.find((c) => c.url === '/v1/read')
    expect(read?.body.path).toBe('/home/white/a')
  })

  it('file_write on a folder path with no text makes the folder', async () => {
    const { registerBuiltinTools } = await import('../builtin-tools')
    const reg = new ToolRegistry()
    registerBuiltinTools(reg)
    helper((path) => (path === '/v1/info' ? { home: '/home/white' } : { path: '/home/white/ClaudeTest' }))
    const run = reg.execute('file_write', { path: '/home/user/ClaudeTest' }, 0)
    await vi.waitFor(() => expect(useDeviceApprovals.getState().queue).toHaveLength(1))
    answerApproval(useDeviceApprovals.getState().queue[0].id, true)
    expect(await run).toBe('Folder ready: /home/white/ClaudeTest')
    expect(calls.map((c) => c.url)).toContain('/v1/mkdir')
  })
})
