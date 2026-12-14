// The Toolbox: small tools that live on your own machines (the Pi, a server)
// and open from the app. Each tool is a name and an address. The address is
// asked for once and kept on this computer only; nothing about it ships in the
// app, so the public repo carries no private host names.

export interface BuiltInTool {
  id: string
  name: string
  /** One line: what the tool is for. */
  about: string
  /** Shown in the address box until the user types their own. */
  example: string
}

export const BUILT_IN_TOOLS: BuiltInTool[] = [
  {
    id: 'apktool-studio',
    name: 'Apktool Studio',
    about: 'Decode an APK, edit its files with search and find-usages, rebuild and sign it. Runs on your Pi.',
    example: 'https://your-pi.example.ts.net:8443/studio',
  },
]

/** Only plain web addresses open. Anything else (javascript:, file:, a bare
 *  word) is refused, so a mistyped or pasted value can never run code. */
export function cleanToolUrl(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  let u: URL
  try {
    u = new URL(t)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  return u.toString()
}
