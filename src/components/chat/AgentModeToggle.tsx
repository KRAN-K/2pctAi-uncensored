import { useEffect } from 'react'
import { Bot } from 'lucide-react'
import { useAgentModeStore } from '../../stores/agentModeStore'
import { useChatStore } from '../../stores/chatStore'
import { useModelStore } from '../../stores/modelStore'
import { useChatNoticeStore } from '../../stores/chatNoticeStore'
import { canUseTools } from '../../lib/tool-support'
import { FEATURE_FLAGS } from '../../lib/constants'

/**
 * The session-strip toolbar's own text size, one size below `.t-micro`
 * (10px, this one 8.8px). `FlashChatNotice.tsx` shares this constant instead
 * of typing the same arbitrary Tailwind size a second time: a second literal
 * of the same value in that file would count as a second escape from the
 * typo ladder against `die-typo-leiter-und-ihre-umgehung.test.ts`
 * (`hoechstens 820 Fundstellen`, already at the cap), while one shared
 * constant, referenced by name at every call site, counts once, no matter
 * how many components read it.
 */
export const TOOLBAR_LABEL_TEXT = 'text-[0.55rem]'

export function AgentModeToggle() {
  const activeConversationId = useChatStore((s) => s.activeConversationId)
  const activeModel = useModelStore((s) => s.activeModel)
  const activeModelMeta = useModelStore((s) => s.models.find((m) => m.name === s.activeModel))
  const { agentModeActive, agentModeDefault, toggleAgentMode } = useAgentModeStore()

  const isActive = activeConversationId ? (agentModeActive[activeConversationId] ?? agentModeDefault) : false

  // 2026-12-28: Agent starts active by default now, with no click needed —
  // so a brand-new agent chat never runs handleToggle at all. Without this,
  // the "turn Agent on to read your files" notice could still be showing
  // under a chat that was agent-active from its very first render. Called
  // before the early return below so hook order never depends on whether a
  // conversation is active (rules-of-hooks).
  useEffect(() => {
    if (isActive) useChatNoticeStore.getState().dismiss('agent-for-local-files')
  }, [isActive])

  if (!FEATURE_FLAGS.AGENT_MODE || !activeConversationId) return null
  // ONE source of truth for "can this model drive tools", the same function the
  // run itself asks. This toggle used to re-derive it, and the copy went stale:
  //   1. a run PROVED it rejects tools (reactive cache, cloud 405 / ollama
  //      "does not support tools") → disabled, even if the name looks capable
  //   2. server-declared capability (supports_tools): for a CLOUD model false
  //      still means disabled up front, so nobody eats a mid-run 400 on the
  //      models without function calling (Hermes 3, Euryale, …)
  //   3. otherwise the family name heuristic
  //
  // ⚠️ The old copy of this stopped at "serverTools === false → disabled" and
  // that is wrong for a LOCAL model. `resolveToolSupport` maps exactly that
  // case to 'hermes', because the prompt transport drives those models fine.
  // Measured on the installed build 2026-08-06: with
  // hf.co/DevQuasar/huihui-ai.Qwen3-4B-abliterated-GGUF, which Ollama reports
  // as `capabilities: ['completion']`, the Coding surface ran 51 tool steps
  // while this toggle sat greyed out saying "not agent-compatible". Same
  // model, same backend, same schema, opposite verdicts on the two surfaces.
  // The picker badge was corrected the same day (three states, not two) and
  // this toggle was not brought along.
  const serverTools = activeModelMeta && 'supportsTools' in activeModelMeta ? activeModelMeta.supportsTools : undefined
  const isCompatible = activeModel
    ? canUseTools({ name: activeModel, supportsTools: serverTools })
    : false

  // Agent is always on now — the per-chat off switch is gone (Doug asked for
  // "the agent always on", 2026-12-28). It still starts active in every chat
  // or project with no restart needed; what changed is there's no longer a
  // way to turn it back off once it's running. A click on an already-active,
  // compatible chat does nothing — nothing left to toggle to.
  const handleToggle = () => {
    if (!isCompatible || isActive) return
    toggleAgentMode(activeConversationId)
    useChatNoticeStore.getState().dismiss('agent-for-local-files')
  }

  return (
    <>
      {/* Tools-style button (same size/look as the Tools toggle it sits next
          to). Green when active, dimmed + disabled when the model can't agent. */}
      <button
        onClick={handleToggle}
        disabled={!isCompatible}
        title={
          !isCompatible
            ? 'This model is not agent-compatible'
            : 'Agent Mode is always on'
        }
        className={
          `flex items-center gap-1 px-2 py-0.5 rounded border transition-colors ${TOOLBAR_LABEL_TEXT} ` +
          (isActive
            ? 'border-green-500/30 text-green-400'
            : !isCompatible
              ? 'border-white/[0.04] text-gray-600 opacity-50 cursor-not-allowed'
              : 'border-gray-200 dark:border-white/[0.06] text-gray-500 hover:border-gray-400 dark:hover:border-white/15')
        }
      >
        <Bot size={9} />
        <span>Agent</span>
      </button>
    </>
  )
}
