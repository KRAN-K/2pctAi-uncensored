import { useDeviceApprovals, answerApproval } from '../../lib/device-helper'
import { useDismissOnEscape } from '../../hooks/useDismissOnEscape'

/** The box that asks before the chat changes anything on this computer. Shown wherever you are in the app. */
export function DeviceApprovalDialog() {
  const first = useDeviceApprovals((s) => s.queue[0])
  // Escape means "no" here, same as the button: a silent close would leave
  // the change neither approved nor denied.
  useDismissOnEscape(!!first, () => { if (first) answerApproval(first.id, false) })
  if (!first) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" data-testid="device-approval">
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#1e1e1e] p-4 shadow-xl">
        <div className="t-control font-medium text-white pb-1">The chat wants to change this computer</div>
        <div className="t-control text-gray-200 pb-2" data-testid="device-approval-title">{first.title}</div>
        {first.detail && <pre className="max-h-56 overflow-auto rounded-md bg-black/40 p-2 t-micro text-gray-300 whitespace-pre-wrap break-words" data-testid="device-approval-detail">{first.detail}</pre>}
        <div className="flex flex-wrap gap-2 pt-3">
          <button onClick={() => answerApproval(first.id, true)} data-testid="device-approve" className="px-3 py-1.5 rounded-md bg-violet-500/40 t-control text-white hover:bg-violet-500/60">Allow this one</button>
          <button onClick={() => answerApproval(first.id, true, true)} data-testid="device-approve-session" className="px-3 py-1.5 rounded-md bg-white/10 t-control text-gray-200 hover:bg-white/15">Allow, and let it work for this session</button>
          <button onClick={() => answerApproval(first.id, false)} data-testid="device-deny" className="px-3 py-1.5 rounded-md bg-white/5 t-control text-gray-300 hover:bg-white/10">No</button>
        </div>
      </div>
    </div>
  )
}
