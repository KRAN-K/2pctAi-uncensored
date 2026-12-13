// Free hints (2%Ai fork). The paid Cloud hints are gone; this keeps the idea:
// a quiet one-line pointer to something the app can already do for free.
// One hint at a time, each can be dismissed for good.

export type TipId = 'projects' | 'plugins' | 'home-ai' | 'sync'

export interface Tip { id: TipId; text: string; action: 'settings-mcp' | 'settings-sync' | 'new-project' | 'settings-providers' }

export interface TipState {
  projectCount: number
  mcpServerCount: number
  syncEnabled: boolean
  dismissed: TipId[]
}

const ALL: Tip[] = [
  { id: 'projects', text: 'Group chats in a project, pin it, or switch it to a code base.', action: 'new-project' },
  { id: 'plugins', text: 'Plugins give the model GitHub, Gmail, files, web search and more. Free.', action: 'settings-mcp' },
  { id: 'home-ai', text: 'Run your own AI on a Raspberry Pi and reach it from every device.', action: 'settings-providers' },
  { id: 'sync', text: 'Sign in with Google to keep chats and projects the same on every device.', action: 'settings-sync' },
]

/** The one tip to show now, or null. A tip that already describes something the
 *  user has done is not shown. */
export function nextTip(s: TipState): Tip | null {
  const done: Partial<Record<TipId, boolean>> = {
    projects: s.projectCount > 0,
    plugins: s.mcpServerCount > 0,
    sync: s.syncEnabled,
  }
  return ALL.find((t) => !s.dismissed.includes(t.id) && !done[t.id]) ?? null
}
