import { isTauri } from '../api/in-tauri'

/**
 * True on the website build (2pct.app/AiBeta): a browser page, not the desktop
 * app or the phone app, and not the Vite dev server. There the AI lives on the
 * Pi, so the local setup wizard (Ollama, ComfyUI, models) has nothing to do.
 */
export function isHostedWeb(): boolean {
  return !isTauri() && !import.meta.env.DEV
}
