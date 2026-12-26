/**
 * The `image` tool: make a picture through the Pi (Perchance picture maker, pi-server/perchance).
 * Sends the device's 2%Ai session token to the Pi and gets a link back; no key is involved.
 * Only available when signed in to 2%Ai sync.
 */
import type { MCPToolDefinition } from '../api/mcp/types'
import { useSyncStore } from '../stores/syncStore'

export const IMAGE_TOOL = 'image'

export const IMAGE_TOOL_DEF: MCPToolDefinition = {
  name: IMAGE_TOOL,
  description: 'Make a picture from a text description. Returns a markdown image line: put it in your answer so the user sees the picture.',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'What the picture shows, in detail' },
      negative_prompt: { type: 'string', description: 'What to leave out' },
      style: { type: 'string', description: 'Style preset, e.g. Cinematic, Concept Art, Painted Anime Plus' },
      aspect_ratio: { type: 'string', description: '512x768, 512x512, 768x512, portrait, landscape or square' },
    },
    required: ['prompt'],
  },
  category: 'system',
  source: 'builtin',
}

const PICK = ['prompt', 'negative_prompt', 'style', 'aspect_ratio'] as const

export async function runImageTool(args: Record<string, unknown>, fetchFn: typeof fetch = fetch): Promise<string> {
  const { serverUrl, token } = useSyncStore.getState()
  if (!token) return 'Error: sign in with Google first (Settings → Sign in and sync). Pictures are made on your Pi.'
  const prompt = String(args.prompt ?? '').trim()
  if (!prompt) return 'Error: say what the picture should show (prompt).'
  const body: Record<string, unknown> = {}
  for (const k of PICK) if (typeof args[k] === 'string' && args[k]) body[k] = args[k]
  try {
    const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/image/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) {
      let detail = text
      try { detail = (JSON.parse(text) as { detail?: string }).detail ?? text } catch { /* plain text */ }
      return `Error: ${detail}`
    }
    const url = (JSON.parse(text) as { url?: string }).url
    if (!url) return 'Error: the Pi sent no picture.'
    return `Picture made. Put this exact line in your answer:\n![${prompt.slice(0, 80).replace(/[\[\]\n]/g, ' ')}](${url})`
  } catch {
    return 'Error: the Pi did not answer.'
  }
}
