/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest'
import { planPush, planPull, pickSettings, cleanSecrets, chunkItems, SYNCED_SETTINGS, type SyncItem, type SyncMemory, type LocalSnapshot } from '../engine'

const chat = (id: string, updatedAt: number, extra: object = {}) => ({ id, title: id, messages: [], mode: 'lu', updatedAt, createdAt: 1, ...extra }) as any
const project = (id: string, updatedAt: number) => ({ id, name: id, kind: 'normal', folder: '', pinned: false, createdAt: 1, updatedAt }) as any
const mem = (o: Partial<SyncMemory> = {}): SyncMemory => ({ synced: {}, settingsHash: null, settingsUpdatedAt: 0, ...o })
const snap = (o: Partial<LocalSnapshot> = {}): LocalSnapshot => ({ chats: [], projects: [], settings: {}, ...o })

describe('settings filter', () => {
  it('sends only the named settings, never keys or endpoints', () => {
    const out = pickSettings({ temperature: 0.5, apiEndpoint: 'http://x', hfToken: 'secret', theme: 'dark' })
    expect(out).toEqual({ temperature: 0.5, theme: 'dark' })
  })
  it('no synced setting name looks like a secret', () => {
    for (const k of SYNCED_SETTINGS) if (k !== 'maxTokens') expect(k).not.toMatch(/token|secret|passw|apikey|api_key|privatekey/i)
  })
})

describe('planPush', () => {
  it('sends new and edited items, skips unchanged ones', () => {
    const plan = planPush(
      snap({ chats: [chat('a', 5), chat('b', 9)], projects: [project('p', 3)] }),
      mem({ synced: { 'chat:a': 5, 'chat:b': 7, 'project:p': 3 }, settingsHash: '{}' }), 100)
    expect(plan.items.map((i) => i.id)).toEqual(['b'])
  })
  it('turns a local deletion into a tombstone', () => {
    const plan = planPush(snap(), mem({ synced: { 'chat:gone': 5, 'project:old': 2 }, settingsHash: '{}' }), 100)
    expect(plan.items.map((i) => [i.kind, i.id, i.deleted])).toEqual([['chat', 'gone', true], ['project', 'old', true]])
  })
  it('never sends remote-mode chats', () => {
    const plan = planPush(snap({ chats: [chat('r', 1, { mode: 'remote' })] }), mem({ settingsHash: '{}' }), 1)
    expect(plan.items).toEqual([])
  })
  it('sends settings once, then not again until they change', () => {
    const s = { temperature: 0.7 }
    const first = planPush(snap({ settings: s }), mem(), 50)
    expect(first.items.find((i) => i.kind === 'settings')?.updated_at).toBe(50)
    const second = planPush(snap({ settings: s }), mem({ settingsHash: first.settingsHash, settingsUpdatedAt: 50 }), 60)
    expect(second.items).toEqual([])
    const third = planPush(snap({ settings: { temperature: 0.9 } }), mem({ settingsHash: first.settingsHash, settingsUpdatedAt: 50 }), 70)
    expect(third.items).toHaveLength(1)
  })
  it('skips an item that is too big', () => {
    const big = chat('big', 1, { messages: ['x'.repeat(4_600_000)] })
    const plan = planPush(snap({ chats: [big] }), mem({ settingsHash: '{}' }), 1)
    expect(plan.skippedTooBig).toEqual(['chat:big'])
    expect(plan.items).toEqual([])
  })
})

describe('planPull', () => {
  const it_ = (kind: any, id: string, ts: number, data: any = null, deleted = false): SyncItem => ({ kind, id, updated_at: ts, deleted, data })
  it('takes new remote chats and newer edits, keeps newer local ones', () => {
    const r = planPull(
      [it_('chat', 'n', 5, chat('n', 5)), it_('chat', 'a', 9, chat('a', 9)), it_('chat', 'b', 3, chat('b', 3))],
      snap({ chats: [chat('a', 4), chat('b', 8)] }), mem())
    expect(r.upsertChats.map((c: any) => c.id).sort()).toEqual(['a', 'n'])
    expect(r.synced).toMatchObject({ 'chat:n': 5, 'chat:a': 9 })
  })
  it('a remote deletion removes an older local copy but not a newer one', () => {
    const r = planPull(
      [it_('chat', 'old', 10, null, true), it_('chat', 'fresh', 10, null, true)],
      snap({ chats: [chat('old', 5), chat('fresh', 20)] }), mem())
    expect(r.deleteChatIds).toEqual(['old'])
  })
  it('projects follow the same rule and keep the server timestamp', () => {
    const r = planPull([it_('project', 'p', 9, project('p', 1))], snap({ projects: [project('p', 4)] }), mem())
    expect(r.upsertProjects[0].updatedAt).toBe(9)
  })
  it('settings are taken only when newer than the last agreed and are filtered again', () => {
    const r = planPull([it_('settings', 'settings', 20, { temperature: 1, apiEndpoint: 'http://evil' })], snap(), mem({ settingsUpdatedAt: 10 }))
    expect(r.settingsPatch).toEqual({ temperature: 1 })
    const old = planPull([it_('settings', 'settings', 5, { temperature: 1 })], snap(), mem({ settingsUpdatedAt: 10 }))
    expect(old.settingsPatch).toBeNull()
  })
})

describe('chunkItems', () => {
  it('splits by count', () => {
    const items = Array.from({ length: 120 }, (_, i) => ({ kind: 'chat', id: String(i), updated_at: 1, deleted: false, data: {} }) as SyncItem)
    expect(chunkItems(items, 50).map((c) => c.length)).toEqual([50, 50, 20])
  })
})

describe('side-bar and model choices (prefs)', () => {
  const prefs = { notes: { p1: 'hello' }, modelNotes: { 'a:7b': 'quick code' }, defaultPiModel: 'a:7b', left: { projects: true }, right: { tasks: false } }
  it('sends them once, then only when they change', () => {
    const first = planPush(snap({ prefs }), mem({ settingsHash: '{}' }), 50)
    expect(first.items.find((i) => i.kind === 'prefs')?.updated_at).toBe(50)
    const again = planPush(snap({ prefs }), mem({ settingsHash: '{}', prefsHash: first.prefsHash, prefsUpdatedAt: 50 }), 60)
    expect(again.items).toEqual([])
    const changed = planPush(snap({ prefs: { ...prefs, defaultPiModel: 'b:14b' } }), mem({ settingsHash: '{}', prefsHash: first.prefsHash, prefsUpdatedAt: 50 }), 70)
    expect(changed.items.map((i) => i.kind)).toEqual(['prefs'])
  })
  it('takes newer ones from the server and ignores junk shapes', () => {
    const remote: SyncItem[] = [{ kind: 'prefs', id: 'prefs', updated_at: 80, deleted: false, data: { defaultPiModel: 'x', notes: { a: 1, b: 'ok' }, left: 'no' } }]
    const plan = planPull(remote, snap(), mem({ prefsUpdatedAt: 50 }))
    expect(plan.prefsPatch).toEqual({ defaultPiModel: 'x', notes: { b: 'ok' } })
    expect(plan.prefsUpdatedAt).toBe(80)
    expect(planPull(remote, snap(), mem({ prefsUpdatedAt: 90 })).prefsPatch).toBeNull()
  })
})

describe('cloud provider API keys (secrets)', () => {
  const secrets = { fixed: { anthropic: { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant-1', enabled: true } }, entries: { xkiro: { name: 'xKiro', baseUrl: 'https://api.xkiro.com/v1', apiKey: 'xk-1', enabled: true } } }
  it('sends them once, then only when they change', () => {
    const first = planPush(snap({ secrets }), mem({ settingsHash: '{}' }), 50)
    expect(first.items.find((i) => i.kind === 'secrets')?.updated_at).toBe(50)
    const again = planPush(snap({ secrets }), mem({ settingsHash: '{}', secretsHash: first.secretsHash, secretsUpdatedAt: 50 }), 60)
    expect(again.items).toEqual([])
    const changed = planPush(snap({ secrets: { ...secrets, entries: { xkiro: { ...secrets.entries.xkiro, apiKey: 'xk-2' } } } }), mem({ settingsHash: '{}', secretsHash: first.secretsHash, secretsUpdatedAt: 50 }), 70)
    expect(changed.items.map((i) => i.kind)).toEqual(['secrets'])
  })
  it('takes newer ones from the server and ignores junk shapes', () => {
    const remote: SyncItem[] = [{ kind: 'secrets', id: 'secrets', updated_at: 80, deleted: false, data: { fixed: { 'openai-x': { name: 'X', baseUrl: 'https://x.example/v1', apiKey: 'k' } }, entries: { bad: { baseUrl: 'not-a-url' } } } }]
    const plan = planPull(remote, snap(), mem({ secretsUpdatedAt: 50 }))
    expect(plan.secretsPatch).toEqual({ fixed: { 'openai-x': { name: 'X', baseUrl: 'https://x.example/v1', apiKey: 'k', enabled: true } }, entries: {} })
    expect(plan.secretsUpdatedAt).toBe(80)
    expect(planPull(remote, snap(), mem({ secretsUpdatedAt: 90 })).secretsPatch).toBeNull()
  })
  it('drops anything without a real http(s) address', () => {
    expect(cleanSecrets({ fixed: { x: { name: 'X', apiKey: 'k' } } })).toEqual({ fixed: {}, entries: {} })
    expect(cleanSecrets('not an object')).toEqual({ fixed: {}, entries: {} })
  })
})

describe('chats continued on another device', () => {
  const m = (id: string) => ({ id, role: 'user', content: id })
  it('keeps the newer local edit but takes the extra messages', () => {
    const local = chat('a', 20, { title: 'my title', messages: [m('1'), m('2')] })
    const remote: SyncItem[] = [{ kind: 'chat', id: 'a', updated_at: 10, deleted: false, data: chat('a', 10, { title: 'old', messages: [m('1'), m('2'), m('3')] }) }]
    const plan = planPull(remote, snap({ chats: [local] }), mem())
    expect(plan.upsertChats).toHaveLength(1)
    expect(plan.upsertChats[0].title).toBe('my title')
    expect(plan.upsertChats[0].messages.map((x: any) => x.id)).toEqual(['1', '2', '3'])
  })
  it('does nothing when the messages differ', () => {
    const local = chat('a', 20, { messages: [m('1'), m('x')] })
    const remote: SyncItem[] = [{ kind: 'chat', id: 'a', updated_at: 10, deleted: false, data: chat('a', 10, { messages: [m('1'), m('2'), m('3')] }) }]
    expect(planPull(remote, snap({ chats: [local] }), mem()).upsertChats).toEqual([])
  })
})

describe('project working folder', () => {
  it('keeps this device folder and starts empty on a new device', () => {
    const remoteItem = (): SyncItem[] => [{ kind: 'project', id: 'p', updated_at: 9, deleted: false, data: { ...project('p', 9), kind: 'codebase', folder: 'C:\\other\\pc' } }]
    const have = planPull(remoteItem(), snap({ projects: [{ ...project('p', 1), folder: 'D:\\mine' }] }), mem())
    expect(have.upsertProjects[0].folder).toBe('D:\\mine')
    const fresh = planPull(remoteItem(), snap(), mem())
    expect(fresh.upsertProjects[0].folder).toBe('')
  })
})
