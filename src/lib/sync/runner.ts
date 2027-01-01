// Runs one sync round: pull what changed on the server, merge, push what changed here.
import { useChatStore } from '../../stores/chatStore'
import { useProjectStore, type Project } from '../../stores/projectStore'
import { usePanelStore } from '../../stores/panelStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useSyncStore } from '../../stores/syncStore'
import { useProviderStore } from '../../stores/providerStore'
import { chunkItems, createApi, cleanPrefs, cleanSecrets, pickSettings, planPull, planPush, SETTINGS_ID, stableStringify, type SyncApi, type SyncMemory } from './engine'

let running = false

const memory = (): SyncMemory => {
  const s = useSyncStore.getState()
  return {
    synced: s.synced, settingsHash: s.settingsHash, settingsUpdatedAt: s.settingsUpdatedAt,
    prefsHash: s.prefsHash, prefsUpdatedAt: s.prefsUpdatedAt,
    secretsHash: s.secretsHash, secretsUpdatedAt: s.secretsUpdatedAt,
  }
}
const snapshot = () => ({
  chats: useChatStore.getState().conversations,
  projects: useProjectStore.getState().projects,
  settings: useSettingsStore.getState().settings as unknown as Record<string, unknown>,
  prefs: (() => {
    const p = usePanelStore.getState()
    return { notes: p.notes, modelNotes: p.modelNotes, defaultPiModel: p.defaultPiModel, left: p.left, right: p.right }
  })(),
  secrets: useProviderStore.getState().syncableSecrets(),
})

/** One round. `getToken` returns a fresh Google ID token. */
export async function syncOnce(getToken: () => Promise<string>, api?: SyncApi): Promise<{ pulled: number; pushed: number }> {
  if (running) return { pulled: 0, pushed: 0 }
  running = true
  const st = useSyncStore.getState()
  try {
    const server = api ?? createApi(st.serverUrl, getToken)
    let pulled = 0
    let cursor = st.cursor
    // 1. Pull everything after our cursor and merge it in.
    for (;;) {
      const page = await server.pull(cursor)
      const plan = planPull(page.items, snapshot(), memory())
      if (plan.upsertChats.length || plan.deleteChatIds.length) {
        const gone = new Set(plan.deleteChatIds)
        const incoming = new Map(plan.upsertChats.map((c) => [c.id, c]))
        useChatStore.setState((s) => {
          const kept = s.conversations.filter((c) => !gone.has(c.id)).map((c) => incoming.get(c.id) ?? c)
          const have = new Set(kept.map((c) => c.id))
          const added = plan.upsertChats.filter((c) => !have.has(c.id))
          return { conversations: [...added, ...kept] }
        })
      }
      if (plan.upsertProjects.length || plan.deleteProjectIds.length) {
        useProjectStore.getState().applyRemote(plan.upsertProjects as Project[], plan.deleteProjectIds)
      }
      if (plan.settingsPatch) useSettingsStore.getState().updateSettings(plan.settingsPatch as never)
      if (plan.prefsPatch) {
        const patch = plan.prefsPatch
        usePanelStore.setState((p) => ({
          notes: patch.notes ?? p.notes,
          modelNotes: patch.modelNotes ?? p.modelNotes,
          defaultPiModel: patch.defaultPiModel ?? p.defaultPiModel,
          left: { ...p.left, ...(patch.left ?? {}) } as typeof p.left,
          right: { ...p.right, ...(patch.right ?? {}) } as typeof p.right,
        }))
      }
      if (plan.secretsPatch) useProviderStore.getState().applySyncedSecrets(plan.secretsPatch)
      const cur = useSyncStore.getState()
      const synced = { ...cur.synced, ...plan.synced }
      for (const k of plan.dropSynced) delete synced[k]
      // Taken settings count as agreed: remember their hash, or the two devices
      // would keep pushing the same settings back and forth.
      const agreed = plan.settingsUpdatedAt !== null
        ? { settingsUpdatedAt: plan.settingsUpdatedAt, settingsHash: stableStringify(pickSettings(snapshot().settings)) }
        : {}
      // The same for the side-bar choices: taken ones count as agreed.
      const agreedPrefs = plan.prefsUpdatedAt !== null
        ? { prefsUpdatedAt: plan.prefsUpdatedAt, prefsHash: stableStringify(cleanPrefs(snapshot().prefs)) }
        : {}
      // Same for the synced provider secrets: taken ones count as agreed, or
      // the two devices would keep pushing the same keys back and forth.
      const agreedSecrets = plan.secretsUpdatedAt !== null
        ? { secretsUpdatedAt: plan.secretsUpdatedAt, secretsHash: stableStringify(cleanSecrets(snapshot().secrets)) }
        : {}
      useSyncStore.getState().set({ synced, ...agreed, ...agreedPrefs, ...agreedSecrets })
      pulled += page.items.length
      cursor = page.cursor
      if (!page.more) break
    }
    // 2. Push what changed here.
    const push = planPush(snapshot(), memory(), Date.now())
    let pushed = 0
    const synced = { ...useSyncStore.getState().synced }
    for (const chunk of chunkItems(push.items)) {
      const res = await server.push(chunk)
      for (const a of res.accepted) {
        const item = chunk.find((i) => i.kind === a.kind && i.id === a.id)!
        const key = `${a.kind}:${a.id}`
        if (item.deleted) delete synced[key]
        else if (a.kind !== 'settings' && a.kind !== 'secrets') synced[key] = item.updated_at
        pushed++
      }
      // A conflict means the server holds a newer one; the next pull takes it.
      // The pull cursor is left alone: our own pushes come back on the next
      // pull as items we already hold, which is harmless.
      void res.conflicts
    }
    // A chat or project too big to send (usually a chat with large attached
    // images) used to be dropped here with no trace: it never left this
    // device, never got smaller, and sat in "Not yet synced" forever with
    // nothing on screen explaining why. Name it instead, so it's at least
    // visible (Doug, 2027-01-01).
    const titleFor = (key: string): string => {
      const [kind, ...rest] = key.split(':')
      const id = rest.join(':')
      if (kind === 'chat') return snapshot().chats.find((c) => c.id === id)?.title ?? 'a chat'
      if (kind === 'project') return snapshot().projects.find((p) => p.id === id)?.name ?? 'a project'
      return key
    }
    const tooBigNote = push.skippedTooBig.length
      ? push.skippedTooBig.length === 1
        ? `"${titleFor(push.skippedTooBig[0])}" is too big to sync (likely large attached images) and was skipped.`
        : `${push.skippedTooBig.length} items are too big to sync (likely large attached images) and were skipped.`
      : ''
    useSyncStore.getState().set({
      synced, cursor,
      settingsHash: push.settingsHash, settingsUpdatedAt: push.settingsUpdatedAt,
      prefsHash: push.prefsHash, prefsUpdatedAt: push.prefsUpdatedAt,
      secretsHash: push.secretsHash, secretsUpdatedAt: push.secretsUpdatedAt,
      lastSyncAt: Date.now(), lastError: tooBigNote,
    })
    return { pulled, pushed }
  } catch (e) {
    useSyncStore.getState().set({ lastError: e instanceof Error ? e.message : String(e) })
    throw e
  } finally {
    running = false
  }
}

export { SETTINGS_ID }
