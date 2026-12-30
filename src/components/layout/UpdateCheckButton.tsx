import { useEffect, useState } from 'react'
import { useUpdateStore } from '../../stores/updateStore'
import { isTauri, openExternal } from '../../api/backend'
import { isAndroid } from '../../lib/device-kind'
import { isHostedWeb } from '../../lib/hosted-web'
import { isNarrowViewport, useUIStore } from '../../stores/uiStore'
import { compareBuilds, currentBuildId, fetchAndroidRelease, fetchLatestBuild } from '../../lib/android-update'

type PhoneCheck = { state: 'idle' | 'checking' | 'current' | 'newer' | 'failed'; apkUrl: string }

/**
 * The Android app and the website have no desktop updater. They compare the build they were made from with the
 * newest rolling release on GitHub (android-latest for the app, aibeta-latest for the website). A new build
 * opens the APK download in the app, and reloads the page on the website.
 */
function usePhoneCheck(): { kind: 'android' | 'web' | null; check: PhoneCheck; run: () => Promise<void> } {
  const kind = isTauri() && isAndroid() ? 'android' : isHostedWeb() ? 'web' : null
  const [check, setCheck] = useState<PhoneCheck>({ state: 'idle', apkUrl: '' })
  const run = async () => {
    if (!kind) return
    setCheck((c) => ({ ...c, state: 'checking' }))
    try {
      if (kind === 'android') {
        const r = await fetchAndroidRelease()
        if (!r) return setCheck({ state: 'failed', apkUrl: '' })
        setCheck({ state: compareBuilds(currentBuildId(), r.build) === 'current' ? 'current' : 'newer', apkUrl: r.apkUrl })
      } else {
        const latest = await fetchLatestBuild('aibeta-latest')
        if (!latest) return setCheck({ state: 'failed', apkUrl: '' })
        setCheck({ state: compareBuilds(currentBuildId(), latest) === 'newer' ? 'newer' : 'current', apkUrl: '' })
      }
    } catch {
      setCheck({ state: 'failed', apkUrl: '' })
    }
  }
  useEffect(() => { if (kind) void run() }, [kind]) // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- run() is the one-shot kickoff for this check, not state sync; its first setCheck fires before any await, which is what the rule is reading as "synchronous".
  return { kind, check, run }
}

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

  const phone = usePhoneCheck()
  const hasUpdate = phone.kind ? phone.check.state === 'newer' : updateAvailable && !!latestVersion
  // The website runs the same desktop header on a phone's narrow screen (no
  // mobile shell there), and the long phone copy ("New build: tap to
  // reload") ran into the logo next to it. Below the same width that already
  // hides the desktop label (md), drop it here too — the colour and the
  // version swap still say there's an update, same as the desktop button.
  const narrow = isNarrowViewport(useUIStore((s) => s.viewportWidth))

  const colour = hasUpdate
    ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
    : 'text-red-700 dark:text-red-400 hover:bg-red-500/10'

  const phoneText = phone.kind
    ? { idle: 'Check for updates', checking: 'Checking…', current: 'Up to date', newer: phone.kind === 'android' ? 'New build: tap to update' : 'New build: tap to reload', failed: 'Could not check' }[phone.check.state]
    : null
  const phoneTitle = phone.kind
    ? phone.check.state === 'newer'
      ? phone.kind === 'android' ? 'A newer Android build is ready. Tap to download it, then open the file and tap Install. Your chats stay.' : 'A newer version of the website is ready. Tap to reload the page.'
      : phone.check.state === 'current' ? `You have v${currentVersion}, the newest build. Tap to check again.`
      : phone.check.state === 'failed' ? 'Could not reach GitHub. Tap to try again.' : 'Tap to check for a newer build.'
    : null
  const title = phoneTitle ?? isChecking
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
      disabled={phone.kind ? phone.check.state === 'checking' : isChecking}
      onClick={() => {
        if (phone.kind) {
          if (phone.check.state === 'newer') {
            if (phone.kind === 'android') void openExternal(phone.check.apkUrl)
            else window.location.reload()
          } else void phone.run()
          return
        }
        // A release the user once said "Later" to must show again after they
        // ask on purpose.
        clearDismiss()
        void checkForUpdate(true)
      }}
      title={title}
      className={`flex items-center gap-1 rounded-md px-2 py-1 t-micro font-medium whitespace-nowrap transition-colors disabled:opacity-70 ${colour}`}
    >
      <span className={phone.kind ? (narrow ? 'hidden' : '') : 'hidden md:inline'}>{phoneText ?? (isChecking ? 'Checking…' : 'Check for updates')}</span>
      <span>
        v{currentVersion}
        {hasUpdate ? ` → v${latestVersion}` : ''}
      </span>
    </button>
  )
}
