// Your GitHub repos on the Pi: pull them, and see how many are there. The Pi holds the GitHub token;
// the app only asks it to pull and reads the result. The chat AI uses the pulled repos by itself.

export interface RepoTarget { serverUrl: string; token: string }
export interface RepoStatus {
  configured: boolean
  allowed: boolean
  running: boolean
  progress: string
  error: string
  lastSync: number
  repos: { name: string; files: number }[]
}

const base = (t: RepoTarget) => t.serverUrl.replace(/\/+$/, '')
const auth = (t: RepoTarget) => ({ Authorization: `Bearer ${t.token}` })

function failure(res: Response): Error {
  if (res.status === 401) return new Error('Your sign-in ran out. Sign in again.')
  if (res.status === 403) return new Error('This account is not set up for your repos on the Pi.')
  if (res.status === 503) return new Error('GitHub is not set up on the Pi.')
  return new Error(`The Pi answered ${res.status}.`)
}

export async function repoStatus(t: RepoTarget, f: typeof fetch = fetch): Promise<RepoStatus> {
  const res = await f(`${base(t)}/v1/repos/status`, { headers: auth(t) })
  if (!res.ok) throw failure(res)
  const j = (await res.json()) as Partial<{ configured: boolean; allowed: boolean; running: boolean; progress: string; error: string; last_sync: number; repos: { name: string; files: number }[] }>
  return {
    configured: !!j.configured,
    allowed: !!j.allowed,
    running: !!j.running,
    progress: j.progress ?? '',
    error: j.error ?? '',
    lastSync: j.last_sync ?? 0,
    repos: j.repos ?? [],
  }
}

/** Check GitHub and pull what changed: every repo, or only the ones named (full names, owner/name). */
export async function repoPull(t: RepoTarget, only?: string[], f: typeof fetch = fetch): Promise<void> {
  const res = await f(`${base(t)}/v1/repos/sync`, {
    method: 'POST',
    headers: only ? { ...auth(t), 'Content-Type': 'application/json' } : auth(t),
    body: only ? JSON.stringify({ repos: only }) : undefined,
  })
  if (!res.ok) throw failure(res)
}

/** One line for the screen: "GitHub: 12 repos, 3400 files" or what is going on. */
export function repoLine(s: RepoStatus): string {
  if (s.running) return s.progress ? `Pulling GitHub repos: ${s.progress}` : 'Pulling GitHub repos'
  if (s.error) return s.error
  if (!s.repos.length) return 'No GitHub repos pulled'
  const files = s.repos.reduce((n, r) => n + r.files, 0)
  return `GitHub: ${s.repos.length} repos, ${files} files`
}
