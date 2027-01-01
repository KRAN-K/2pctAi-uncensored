/**
 * Updates for the Android app, straight from the GitHub repo.
 *
 * The desktop app updates through Tauri's updater; that plugin has no phone
 * build. Instead the Android workflow keeps one rolling release,
 * `android-latest`, holding the newest APK and a note "build: <commit>".
 * The app knows which commit it was built from, compares, and on a click
 * opens the APK download. The APKs share one signing key, so Android
 * installs the new one over the old one and keeps your chats.
 */

export const ANDROID_REPO = 'KRAN-K/2pctAi-uncensored'
export const ANDROID_TAG = 'android-latest'
// The workflow names the asset with the app's version baked in
// (2pctAi-v3.1.20-debug.apk), which changes on every version bump. Matching
// that literally (the old, version-less "2pctAi-debug.apk") meant no asset
// ever matched once the workflow started versioning the name: the app
// always reported "you have the newest build" no matter what was actually
// published (Doug, 2027-01-01). Match the shape instead of one exact name.
const APK_NAME_RE = /^2pctAi(-v[\w.]+)?-debug\.apk$/

/** The commit this build was made from. Empty on builds that were not made by the workflow. */
export function currentBuildId(): string {
  // Written out in full on purpose: Vite swaps this exact text for the value at build time.
  const v = import.meta.env.VITE_LU_BUILD_ID as string | undefined
  return (v ?? '').trim().toLowerCase()
}

export interface AndroidRelease {
  build: string
  apkUrl: string
  publishedAt: string
}

/** Reads the rolling release as GitHub's API returns it. Anything else is no release. */
export function parseAndroidRelease(raw: unknown): AndroidRelease | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { body?: unknown; assets?: unknown; published_at?: unknown }
  const body = typeof r.body === 'string' ? r.body : ''
  const m = /build:\s*([0-9a-f]{7,40})/i.exec(body)
  if (!m) return null
  const assets = Array.isArray(r.assets) ? r.assets : []
  const apk = assets.find((a) => a && typeof a === 'object' && APK_NAME_RE.test(String((a as { name?: unknown }).name ?? ''))) as
    | { browser_download_url?: unknown } | undefined
  const url = apk && typeof apk.browser_download_url === 'string' ? apk.browser_download_url : ''
  if (!/^https:\/\/github\.com\//.test(url)) return null
  return { build: m[1].toLowerCase(), apkUrl: url, publishedAt: typeof r.published_at === 'string' ? r.published_at : '' }
}

export type AndroidUpdateState = 'newer' | 'current' | 'unknown'

/** Two commit ids name the same build when one starts with the other. */
export function compareBuilds(current: string, latest: string): AndroidUpdateState {
  if (!current || !latest) return 'unknown'
  return current.startsWith(latest) || latest.startsWith(current) ? 'current' : 'newer'
}

export async function fetchAndroidRelease(): Promise<AndroidRelease | null> {
  const res = await fetch(`https://api.github.com/repos/${ANDROID_REPO}/releases/tags/${ANDROID_TAG}`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) return null
  return parseAndroidRelease(await res.json())
}

/** The commit a rolling release was built from (its note "build: <commit>"), or '' when it cannot be read.
 *  Used for the website (`aibeta-latest`) too, which has no APK. */
export async function fetchLatestBuild(tag: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${ANDROID_REPO}/releases/tags/${tag}`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) return ''
  const body = ((await res.json()) as { body?: unknown }).body
  const m = /build:\s*([0-9a-f]{7,40})/i.exec(typeof body === 'string' ? body : '')
  return m ? m[1].toLowerCase() : ''
}
