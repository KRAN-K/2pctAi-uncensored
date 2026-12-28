// Which surface a chat or project was made on: 'phone' (the Android app),
// 'desktop' (the Tauri app on Mac/Windows/Linux) or 'web' (2pct.app in a
// browser). Stamped once at creation (types/chat.ts's ChatOrigin,
// stores/projectStore.ts's ProjectOrigin) and never changed, so it travels
// with the item through sync (lib/sync/engine.ts) and shows which device a
// chat started on, even once it's synced everywhere.
import { isAndroid, isIOS, isNativeDesktop } from './device-kind'
import { isHostedWeb } from './hosted-web'

export type Origin = 'phone' | 'desktop' | 'web'

export function currentOrigin(): Origin {
  if (isAndroid() || isIOS()) return 'phone'
  if (isNativeDesktop()) return 'desktop'
  if (isHostedWeb()) return 'web'
  // Dev server or an unlabeled build: closest guess is desktop (it is what
  // every local `npm run dev` and Tauri dev session is).
  return 'desktop'
}

export const ORIGIN_LABEL: Record<Origin, string> = {
  phone: 'Phone',
  desktop: 'Desktop',
  web: 'Web',
}
