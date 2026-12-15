import { useUpdateStore } from '../../stores/updateStore'

/**
 * "Check for updates" at the top, next to Settings. Red letters while this
 * copy is current, green letters while a newer release exists. The version
 * stands in the same button. A click asks GitHub right now; the Update badge
 * on the right keeps the download and restart steps.
 */
export function UpdateCheckButton() {
  const currentVersion = useUpdateStore((s) => s.currentVersion)
  const latestVersion = useUpdateStore((s) => s.latestVersion)
  const updateAvailable = useUpdateStore((s) => s.updateAvailable)
  const isChecking = useUpdateStore((s) => s.isChecking)
  const lastCheckFailed = useUpdateStore((s) => s.lastCheckFailed)
  const checkForUpdate = useUpdateStore((s) => s.checkForUpdate)
  const clearDismiss = useUpdateStore((s) => s.clearDismiss)

  const hasUpdate = updateAvailable && !!latestVersion

  const colour = hasUpdate
    ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
    : 'text-red-700 dark:text-red-400 hover:bg-red-500/10'

  const title = isChecking
    ? 'Checking for updates'
    : hasUpdate
      ? `Update available: v${latestVersion}. You have v${currentVersion}. Click to check again.`
      : lastCheckFailed
        ? `Could not reach the update server. You have v${currentVersion}. Click to try again.`
        : `You have v${currentVersion}, the newest one. Click to check for updates.`

  return (
    <button
      type="button"
      data-testid="update-check-button"
      data-update={hasUpdate ? 'yes' : 'no'}
      disabled={isChecking}
      onClick={() => {
        // A release the user once said "Later" to must show again after they
        // ask on purpose.
        clearDismiss()
        void checkForUpdate(true)
      }}
      title={title}
      className={`flex items-center gap-1 rounded-md px-2 py-1 t-micro font-medium whitespace-nowrap transition-colors disabled:opacity-70 ${colour}`}
    >
      <span className="hidden md:inline">{isChecking ? 'Checking…' : 'Check for updates'}</span>
      <span>
        v{currentVersion}
        {hasUpdate ? ` → v${latestVersion}` : ''}
      </span>
    </button>
  )
}
