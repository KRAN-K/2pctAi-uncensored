/**
 * "Update available" for the open Android package.
 *
 * The APK comes from GitHub, so no store tells its users about a new version.
 * At most once a day the app asks for the newest published release (Rust,
 * commands/app_update.rs): a version number and the address of the APK, no
 * user data. A store build and iOS never ask.
 *
 * The button opens the official download in the browser. The app does not
 * install anything itself: that would take REQUEST_INSTALL_PACKAGES, and the
 * one manifest is also the one of the Play package. Android checks the
 * signature when the APK is installed over this one, and the data stays.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { backendCall } from '../../api/backend'
import { safeJSONStorage } from '../../lib/storage-quota'
import type { StorePreset } from '../policy/storePolicy'

export const UPDATE_EVERY_MS = 24 * 60 * 60 * 1000
// The repository is fixed by the number in commands/app_update.rs.
const DOWNLOAD_PREFIX = 'https://github.com/KRAN-K/'

export interface AppUpdate {
  /** Short name of the build (first 7 characters of its commit). */
  version: string
  /** The commit the build was made from. */
  build: string
  url: string
  /** The SHA-256 GitHub states for the APK, when it does. */
  sha256: string | null
}

// The workflow bakes the app's version into the asset name
// (2pctAi-v3.1.20-debug.apk), which changes on every version bump, so an
// exact-name-and-url match against the old version-less "2pctAi-debug.apk"
// never matched once that started: the hint always said "up to date" no
// matter what was actually published (Doug, 2027-01-01). Match the shape
// and the download host instead of one fixed name.
const APK_NAME_RE = /^2pctAi(-v[\w.]+)?-debug\.apk$/
const APK_URL_PREFIX = `${DOWNLOAD_PREFIX}2pctAi-uncensored/releases/download/android-latest/`

/** Pure: the update in an answer, or null. It is the rolling phone release of this repository:
 *  a note "build: <commit>" and the APK at its exact address. */
export function readRelease(raw: unknown): AppUpdate | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { tag?: unknown; body?: unknown; assets?: unknown }
  if (r.tag !== 'android-latest' || typeof r.body !== 'string' || !Array.isArray(r.assets)) return null
  const m = /build:\s*([0-9a-f]{7,40})/i.exec(r.body)
  if (!m) return null
  const asset = r.assets.find((a: { name?: unknown; url?: unknown }) =>
    typeof a?.name === 'string' && APK_NAME_RE.test(a.name) &&
    typeof a?.url === 'string' && a.url === `${APK_URL_PREFIX}${a.name}`,
  ) as { digest?: unknown; url: string } | undefined
  if (!asset) return null
  const digest = typeof asset.digest === 'string' ? /^sha256:([0-9a-f]{64})$/.exec(asset.digest)?.[1] ?? null : null
  const build = m[1].toLowerCase()
  return { version: build.slice(0, 7), build, url: asset.url, sha256: digest }
}

/** The commit this build was made from. Empty on a build the workflow did not make. */
export function ownBuild(): string {
  // Written out in full on purpose: Vite swaps this exact text for the value at build time.
  const v = import.meta.env.VITE_LU_BUILD_ID as string | undefined
  return (v ?? '').trim().toLowerCase()
}

/** Pure: is `latest` another build than `current`. Two commit ids name the same build when one starts with the other. */
export function isNewerBuild(latest: string, current: string): boolean {
  if (!latest || !current) return false
  return !(current.startsWith(latest) || latest.startsWith(current))
}

/** Pure: does this build have the hint at all. */
export function updateHintOffered(preset: StorePreset, os: string | null | undefined): boolean {
  return preset === 'open' && os === 'android'
}

/** Pure: is a check due. A clock that went backwards counts as due. */
export function checkDue(lastAt: number, now: number): boolean {
  return !(lastAt > 0) || now < lastAt || now - lastAt >= UPDATE_EVERY_MS
}

interface UpdateState {
  checkedAt: number
  latest: AppUpdate | null
  /** The version the start hint was shown for: once per version. */
  announced: string | null
  set: (next: Partial<Pick<UpdateState, 'checkedAt' | 'latest' | 'announced'>>) => void
}

export const useAppUpdate = create<UpdateState>()(
  persist(
    (set) => ({ checkedAt: 0, latest: null, announced: null, set: (next) => set(next) }),
    {
      name: 'lu-mobile-app-update',
      storage: safeJSONStorage(),
      partialize: (s) => ({ checkedAt: s.checkedAt, latest: s.latest, announced: s.announced }),
    },
  ),
)

/** Pure: the update to show on this version. A stored one that is installed by now is none. */
export function shownUpdate(latest: AppUpdate | null, current: string = ownBuild()): AppUpdate | null {
  return latest && isNewerBuild(latest.build, current) ? latest : null
}

let running: Promise<void> | null = null

/** Ask if a day has passed. A failure says nothing and is asked again on the next start. */
export function checkForUpdate(now: number = Date.now(), force = false): Promise<void> {
  if (!force && !checkDue(useAppUpdate.getState().checkedAt, now)) return Promise.resolve()
  running ??= backendCall<unknown>('app_latest_release')
    .then((raw) => {
      const latest = readRelease(raw)
      // An answer without a usable APK keeps what was known: a release can be up before its files are.
      useAppUpdate.getState().set(latest ? { checkedAt: now, latest } : { checkedAt: now })
    })
    .catch(() => {})
    .finally(() => {
      running = null
    })
  return running
}

/** Only for tests. */
export function __resetAppUpdateForTests(): void {
  running = null
  useAppUpdate.setState({ checkedAt: 0, latest: null, announced: null })
}
