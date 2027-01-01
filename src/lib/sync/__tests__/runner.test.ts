/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach } from 'vitest'
import { syncOnce } from '../runner'
import { useChatStore } from '../../../stores/chatStore'
import { useProjectStore } from '../../../stores/projectStore'
import { useSyncStore } from '../../../stores/syncStore'
import type { SyncApi, SyncItem } from '../engine'

/** A fake server that behaves like pi-server/sync: newest edit wins. */
function fakeServer() {
  const items = new Map<string, SyncItem & { seq: number }>()
  let seq = 0
  const api: SyncApi = {
    async pull(since) {
      const out = [...items.values()].filter((i) => i.seq > since).sort((a, b) => a.seq - b.seq)
      return { items: out, cursor: out.length ? out[out.length - 1].seq : since, more: false }
    },
    async push(list) {
      const accepted: any[] = []
      const conflicts: any[] = []
      for (const it of list) {
        const k = `${it.kind}:${it.id}`
        const ex = items.get(k)
        if (ex && ex.updated_at >= it.updated_at) { conflicts.push(ex); continue }
        items.set(k, { ...it, seq: ++seq })
        accepted.push({ kind: it.kind, id: it.id })
      }
      return { accepted, conflicts, rejected: [], cursor: seq }
    },
  }
  return { api, items }
}

const chat = (id: string, updatedAt: number) => ({ id, title: id, messages: [], mode: 'lu', updatedAt, createdAt: 1 }) as any
const tok = async () => 't'

beforeEach(() => {
  useChatStore.setState({ conversations: [] })
  useProjectStore.setState({ projects: [], selectedProjectId: null })
  useSyncStore.getState().reset()
})

describe('syncOnce', () => {
  it('pushes local chats and projects, and a second device receives them', async () => {
    const { api } = fakeServer()
    useChatStore.setState({ conversations: [chat('a', 5)] })
    useProjectStore.getState().addProject('Shop', 'normal')
    const first = await syncOnce(tok, api)
    expect(first.pushed).toBeGreaterThanOrEqual(2)

    // second device: empty stores and empty sync memory
    useChatStore.setState({ conversations: [] })
    useProjectStore.setState({ projects: [] })
    useSyncStore.getState().reset()
    await syncOnce(tok, api)
    expect(useChatStore.getState().conversations.map((c) => c.id)).toEqual(['a'])
    expect(useProjectStore.getState().projects.map((p) => p.name)).toEqual(['Shop'])
  })

  it('a delete on one device removes it on the other', async () => {
    const { api } = fakeServer()
    useChatStore.setState({ conversations: [chat('a', 5)] })
    await syncOnce(tok, api)
    const mine = { ...useSyncStore.getState() }
    // other device
    useChatStore.setState({ conversations: [] })
    useSyncStore.getState().reset()
    await syncOnce(tok, api)
    expect(useChatStore.getState().conversations).toHaveLength(1)
    useChatStore.setState({ conversations: [] })
    await syncOnce(tok, api) // pushes the tombstone
    // first device comes back
    useChatStore.setState({ conversations: [chat('a', 5)] })
    useSyncStore.getState().set({ cursor: mine.cursor, synced: mine.synced, settingsHash: mine.settingsHash, settingsUpdatedAt: mine.settingsUpdatedAt })
    await syncOnce(tok, api)
    expect(useChatStore.getState().conversations).toEqual([])
  })

  it('a second round with nothing changed pushes nothing and settings do not ping-pong', async () => {
    const { api } = fakeServer()
    await syncOnce(tok, api)
    const again = await syncOnce(tok, api)
    expect(again.pushed).toBe(0)
  })

  it('records the error and rethrows when the server is down', async () => {
    const api: SyncApi = { pull: async () => { throw new Error('Sync server answered 502') }, push: async () => { throw new Error('x') } }
    await expect(syncOnce(tok, api)).rejects.toThrow('502')
    expect(useSyncStore.getState().lastError).toContain('502')
  })

  it('names a chat too big to sync instead of dropping it silently', async () => {
    const { api, items } = fakeServer()
    const huge = { ...chat('big', 5), messages: [{ id: 'm', role: 'user', content: 'x'.repeat(5_000_000) }] }
    useChatStore.setState({ conversations: [huge] })
    await syncOnce(tok, api)
    expect(items.has('chat:big')).toBe(false)
    expect(useSyncStore.getState().lastError).toContain('big')
    expect(useSyncStore.getState().lastError).toContain('too big to sync')
  })
})
