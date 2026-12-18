// "Put 2%Ai on the home screen": what this phone can do.
// Android Chrome offers a real install prompt (beforeinstallprompt); an iPhone has no
// prompt, only Share → Add to Home Screen, so the page shows those steps instead.

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let saved: InstallEvent | null = null
const listeners = new Set<() => void>()

export function captureInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    saved = e as InstallEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    saved = null
    listeners.forEach((l) => l())
  })
}

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export type InstallKind = 'installed' | 'prompt' | 'ios' | 'android-menu' | 'other'

export function installKind(ua: string = navigator.userAgent, standalone = isStandalone()): InstallKind {
  if (standalone) return 'installed'
  if (saved) return 'prompt'
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document)) return 'ios'
  if (/Android/.test(ua)) return 'android-menu'
  return 'other'
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
}

export async function runInstallPrompt(): Promise<boolean> {
  if (!saved) return false
  await saved.prompt()
  const { outcome } = await saved.userChoice
  saved = null
  listeners.forEach((l) => l())
  return outcome === 'accepted'
}
