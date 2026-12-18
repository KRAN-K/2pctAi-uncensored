/**
 * The `github` tool: read, change and build in the user's own GitHub repos, through the Pi.
 *
 * The GitHub token lives only in a file on the Pi (pi-server/sync/github.py). This tool sends the
 * device's 2%Ai session token to the Pi and gets the answer back; no GitHub token ever reaches
 * the app, a chat or memory. Only available when signed in to 2%Ai sync.
 */
import type { MCPToolDefinition } from '../api/mcp/types'
import { useSyncStore } from '../stores/syncStore'

export const GITHUB_TOOL = 'github'

const ACTIONS = ['list_repos', 'list_dir', 'read_file', 'write_file', 'list_runs', 'start_workflow', 'run_status', 'run_failure'] as const

export const GITHUB_TOOL_DEF: MCPToolDefinition = {
  name: GITHUB_TOOL,
  description: 'User\'s GitHub (KRAN-K). write_file = 1 commit. start_workflow builds (android-apk.yml). run_failure shows why a build failed.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: [...ACTIONS], description: 'What to do' },
      repo: { type: 'string', description: 'Repo name' }, path: { type: 'string', description: 'File or folder path' },
      ref: { type: 'string', description: 'Branch or commit to read' }, branch: { type: 'string', description: 'Branch to write to' },
      content: { type: 'string', description: 'New file text' }, message: { type: 'string', description: 'Commit message' },
      workflow: { type: 'string', description: 'Workflow file' }, run_id: { type: 'number', description: 'Run number' },
    },
    required: ['action'],
  },
  category: 'system',
  source: 'builtin',
}

const PICK = ['action', 'repo', 'path', 'ref', 'branch', 'content', 'message', 'workflow', 'run_id'] as const

export async function runGithubTool(args: Record<string, unknown>, fetchFn: typeof fetch = fetch): Promise<string> {
  const { serverUrl, token } = useSyncStore.getState()
  if (!token) return 'Error: sign in with Google first (Settings → Sign in and sync). GitHub works through your Pi.'
  const action = String(args.action ?? '')
  if (!(ACTIONS as readonly string[]).includes(action)) return `Error: unknown action "${action}".`
  const body: Record<string, unknown> = {}
  for (const k of PICK) if (args[k] !== undefined) body[k] = args[k]
  try {
    const res = await fetchFn(`${serverUrl.replace(/\/+$/, '')}/v1/github/run`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) {
      let detail = text
      try { detail = (JSON.parse(text) as { detail?: string }).detail ?? text } catch { /* plain text */ }
      return res.status === 503 ? 'Error: GitHub is not set up on the Pi. Doug has to put the GitHub token file on the Pi.' : `Error: ${detail}`
    }
    return text.length > 12000 ? `${text.slice(0, 12000)}\n…(cut)` : text
  } catch {
    return 'Error: the Pi did not answer.'
  }
}
