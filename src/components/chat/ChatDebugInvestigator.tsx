import { useMemo, useState } from 'react'
import { Bug, CheckCircle2, CircleAlert, Clipboard, Download, Loader2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { getProviderForModel } from '../../api/providers'
import { useChatStore } from '../../stores/chatStore'
import { useModelStore } from '../../stores/modelStore'
import { useGenerationStore } from '../../stores/generationStore'
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape'
import { HINWEIS_TEXT } from '../../lib/hinweis'

type Check = { name: string; status: 'pass' | 'warn' | 'fail'; detail: string }
type Report = {
  generatedAt: string
  app: { platform: string; userAgent: string; online: boolean }
  chat: { id: string | null; projectId: string | null; mode: string | null; messageCount: number; lastMessage: null | { role: string; characters: number } }
  model: { selected: string | null; provider: string | null; modelId: string | null; inLocalInventory: boolean | null }
  checks: Check[]
  notes: string[]
}

function safeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  // Never put credentials or full request headers into a support report.
  return raw
    .replace(/(Bearer\\s+)[^\\s,;]+/gi, '$1[REDACTED]')
    .replace(/(api[_-]?key|authorization|token|secret)(\\s*[:=]\\s*)[^\\s,;]+/gi, '$1$2[REDACTED]')
    .slice(0, 700)
}

function statusLabel(status: Check['status']): string {
  return status === 'pass' ? 'PASS' : status === 'warn' ? 'WARN' : 'FAIL'
}

export function ChatDebugInvestigator() {
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [report, setReport] = useState<Report | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const activeModel = useModelStore((s) => s.activeModel)
  const models = useModelStore((s) => s.models)
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === s.activeConversationId) ?? null)
  const activeRun = useGenerationStore((s) => conversation ? s.runs[conversation.id] : undefined)
  const messages = conversation?.messages ?? []

  useDismissOnEscape(open, () => setOpen(false))

  const reportText = useMemo(() => report ? JSON.stringify(report, null, 2) : '', [report])

  const runInvestigation = async () => {
    if (running) return
    setRunning(true)
    setCopyState('idle')
    const checks: Check[] = []
    const selected = activeModel
    let providerName: string | null = null
    let modelId: string | null = null
    let inventoryMatch: boolean | null = null

    checks.push({
      name: 'App runtime',
      status: typeof window !== 'undefined' ? 'pass' : 'warn',
      detail: typeof window !== 'undefined' ? 'Web runtime is available.' : 'Window runtime is unavailable.',
    })
    checks.push({
      name: 'Network',
      status: typeof navigator !== 'undefined' && navigator.onLine ? 'pass' : 'warn',
      detail: typeof navigator !== 'undefined' && navigator.onLine ? 'Browser reports online.' : 'Browser reports offline; this can be a false negative.',
    })
    checks.push({
      name: 'Selected model',
      status: selected ? 'pass' : 'fail',
      detail: selected ?? 'No model is selected.',
    })

    if (selected) {
      try {
        const resolved = getProviderForModel(selected)
        providerName = resolved.provider.id
        modelId = resolved.modelId
        checks.push({ name: 'Provider routing', status: 'pass', detail: `Selected model routes to provider "${providerName}" with model id "${modelId}".` })

        try {
          const connected = await resolved.provider.checkConnection()
          checks.push({
            name: 'Provider connection',
            status: connected ? 'pass' : 'fail',
            detail: connected ? 'Provider connection check succeeded.' : 'Provider connection check returned false.',
          })
        } catch (error) {
          checks.push({ name: 'Provider connection', status: 'fail', detail: safeError(error) })
        }

        try {
          const available = await resolved.provider.listModels()
          inventoryMatch = available.some((m) => m.id === modelId || m.id === selected)
          checks.push({
            name: 'Model catalogue',
            status: inventoryMatch ? 'pass' : 'warn',
            detail: inventoryMatch
              ? `The selected model appears in the provider catalogue (${available.length} models returned).`
              : `Provider returned ${available.length} models, but the selected model id was not found. Some providers do not expose a complete catalogue.`,
          })
        } catch (error) {
          checks.push({ name: 'Model catalogue', status: 'fail', detail: safeError(error) })
        }
      } catch (error) {
        checks.push({ name: 'Provider routing', status: 'fail', detail: safeError(error) })
      }
    }

    checks.push({
      name: 'Active chat',
      status: conversation ? 'pass' : 'warn',
      detail: conversation ? `${messages.length} messages; ${activeRun ? `run lane: ${activeRun.lane}` : 'no active generation recorded'}.` : 'No conversation is currently open.',
    })

    const last = messages[messages.length - 1]
    const next: Report = {
      generatedAt: new Date().toISOString(),
      app: {
        platform: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
        online: typeof navigator !== 'undefined' ? navigator.onLine : false,
      },
      chat: {
        id: conversation?.id ?? null,
        projectId: conversation?.projectId ?? null,
        mode: conversation?.mode ?? null,
        messageCount: messages.length,
        lastMessage: last ? { role: last.role, characters: typeof last.content === 'string' ? last.content.length : 0 } : null,
      },
      model: {
        selected,
        provider: providerName,
        modelId,
        inLocalInventory: selected ? models.some((m) => m.name === selected || m.model === selected || m.model === modelId) : null,
      },
      checks,
      notes: [
        'This report intentionally excludes chat text, attachments, API keys, access tokens, and authorization headers.',
        'Provider error details are sanitized and truncated. Review the report before sharing it.',
        'If the failure is intermittent, run the investigator immediately after reproducing the problem.',
      ],
    }
    setReport(next)
    setRunning(false)
  }

  const copyReport = async () => {
    if (!reportText) return
    try {
      await navigator.clipboard.writeText(reportText)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  const downloadReport = () => {
    if (!reportText) return
    const blob = new Blob([reportText], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `2pctai-chat-debug-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Run chat debug investigator"
        aria-label="Run chat debug investigator"
        data-testid="chat-debug-investigator"
        className="flex items-center justify-center h-[var(--control-h-sm)] w-[var(--control-h-sm)] rounded-md border border-gray-300 dark:border-white/[0.08] text-gray-500 dark:text-gray-400 hover:text-red-500 hover:border-red-400/50 transition-colors"
      >
        <Bug size={13} />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[150] bg-black/60 flex items-center justify-center p-3" onClick={() => setOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-debug-title"
            className="w-full max-w-xl max-h-[85vh] overflow-hidden rounded-xl lu-elevated flex flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Bug size={16} className="text-red-500" />
                <div>
                  <h2 id="chat-debug-title" className="text-sm font-semibold">Chat Debug Investigator</h2>
                  <p className="t-micro text-gray-500">Run checks and create a shareable support report.</p>
                </div>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close debug investigator" className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-white/10"><X size={15} /></button>
            </header>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="rounded-lg bg-gray-50 dark:bg-white/[0.04] p-3 text-xs text-gray-600 dark:text-gray-300">
                The report includes device/runtime details, active chat metadata, selected model routing, and provider connection/catalogue checks. It does not include your messages or attachments.
              </div>
              <button
                type="button"
                onClick={() => void runInvestigation()}
                disabled={running}
                data-testid="run-chat-debug"
                className="w-full rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-semibold py-2.5 flex items-center justify-center gap-2"
              >
                {running ? <Loader2 size={15} className="animate-spin" /> : <Bug size={15} />}
                {running ? 'Investigating…' : report ? 'Run again' : 'Run investigation'}
              </button>
              {report && (
                <>
                  <div className="space-y-2">
                    {report.checks.map((check) => (
                      <div key={check.name} className="flex gap-2 rounded-md border border-gray-200 dark:border-white/[0.07] p-2.5">
                        {check.status === 'pass' ? <CheckCircle2 size={14} className="text-green-500 shrink-0 mt-0.5" /> : <CircleAlert size={14} className={check.status === 'fail' ? 'text-red-500 shrink-0 mt-0.5' : `${HINWEIS_TEXT.ruhig} shrink-0 mt-0.5`} />}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">{statusLabel(check.status)} · {check.name}</div>
                          <div className="t-micro text-gray-500 dark:text-gray-400 break-words">{check.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="t-micro text-gray-500">Report created {new Date(report.generatedAt).toLocaleString()} · {report.chat.messageCount} chat messages counted (content excluded).</div>
                  <div className="flex gap-2">
                    <button onClick={() => void copyReport()} className="flex-1 rounded-md bg-gray-100 dark:bg-white/[0.08] py-2 text-xs font-medium flex items-center justify-center gap-2">
                      <Clipboard size={13} /> {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy report'}
                    </button>
                    <button onClick={downloadReport} className="flex-1 rounded-md bg-gray-100 dark:bg-white/[0.08] py-2 text-xs font-medium flex items-center justify-center gap-2">
                      <Download size={13} /> Download JSON
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  )
}
