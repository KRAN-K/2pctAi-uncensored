import { X } from 'lucide-react'
import { useChatStore } from '../../stores/chatStore'
import { useMCPStore } from '../../stores/mcpStore'
import { useProjectStore } from '../../stores/projectStore'
import { useSyncStore } from '../../stores/syncStore'
import { useTipsStore } from '../../stores/tipsStore'
import { useUIStore } from '../../stores/uiStore'
import { nextTip } from '../../lib/tips'

/** One quiet free hint at a time under the Projects block (lib/tips.ts). */
export function SidebarTip() {
  const projectCount = useProjectStore((s) => s.projects.length)
  const mcpServerCount = useMCPStore((s) => s.servers.length)
  const syncEnabled = useSyncStore((s) => s.enabled)
  const dismissed = useTipsStore((s) => s.dismissed)
  const dismiss = useTipsStore((s) => s.dismiss)
  const hasChats = useChatStore((s) => s.conversations.length > 0)
  const tip = nextTip({ projectCount, mcpServerCount, syncEnabled, dismissed })
  // Not on a brand new install: let the first chat happen first.
  if (!tip || !hasChats) return null
  return (
    <div className="mx-2 mb-2 flex items-start gap-1.5 rounded-md border border-white/10 bg-white/[0.02] px-2 py-1.5" data-testid="sidebar-tip">
      <p className="flex-1 t-micro leading-snug text-gray-400">
        {tip.text}
        {tip.action !== 'new-project' && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => useUIStore.getState().setView('settings')}
              className="font-medium text-blue-400 hover:underline underline-offset-2"
            >
              Open Settings
            </button>
          </>
        )}
      </p>
      <button type="button" aria-label="Hide this hint" onClick={() => dismiss(tip.id)} className="shrink-0 text-gray-500 hover:text-gray-300">
        <X size={11} />
      </button>
    </div>
  )
}
