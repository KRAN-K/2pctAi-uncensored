import { useState } from 'react'
import { ChevronDown, ChevronRight, Copy, ExternalLink, GitBranch, RefreshCw } from 'lucide-react'
import { usePanelStore } from '../../stores/panelStore'
import { useRepoSync } from '../../hooks/useRepoSync'

/**
 * The GitHub block of the left sidebar: your repos on the Pi, a button to pull them now, and for each repo
 * a tap that offers Copy link and Open in browser. Only shown to accounts the Pi has set up for your repos.
 */
export function SidebarGithub() {
  const repos = useRepoSync()
  const folded = usePanelStore((s) => s.folded.github)
  const toggleFold = usePanelStore((s) => s.toggleFold)
  const [picked, setPicked] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  if (!repos.available) return null

  const copy = (url: string) => {
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(url)
      window.setTimeout(() => setCopied(null), 1500)
    }).catch(() => {})
  }

  return (
    <div className="px-2.5 pb-1.25" aria-label="GitHub">
      <div className="flex items-center justify-between px-1.25 pb-1.25">
        <button
          onClick={() => toggleFold('github')}
          aria-expanded={!folded}
          aria-label={folded ? 'Show GitHub repos' : 'Hide GitHub repos'}
          data-testid="fold-github"
          className="flex items-center gap-1 t-micro font-medium tracking-wide uppercase text-gray-500 hover:text-gray-300"
        >
          {folded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          <GitBranch size={12} />
          GitHub
          <span className="normal-case text-gray-600">({repos.repos.length})</span>
        </button>
        <button
          onClick={() => void repos.pull()}
          title="Pull GitHub repos"
          aria-label="Pull GitHub repos"
          data-testid="sidebar-github-pull"
          disabled={repos.running}
          className="p-1.25 rounded-md text-gray-500 hover:text-gray-300 hover:bg-white/5 disabled:opacity-50"
        >
          <RefreshCw size={12} className={repos.running ? 'animate-spin' : ''} />
        </button>
      </div>
      {!folded && (
        <div className="max-h-56 overflow-y-auto">
          {repos.line && <div className="px-1.25 pb-1.25 t-micro text-gray-500" data-testid="sidebar-github-line">{repos.line}</div>}
          {repos.repos.map((r) => {
            const url = `https://github.com/${r.name}`
            return (
              <div key={r.name}>
                <button
                  onClick={() => setPicked(picked === r.name ? null : r.name)}
                  data-testid="sidebar-github-repo"
                  className="w-full flex items-center justify-between gap-2 px-1.25 py-[3px] rounded-md t-control text-gray-300 hover:bg-white/5"
                >
                  <span className="truncate">{r.name.split('/').pop() ?? r.name}</span>
                  <span className="text-gray-600">{r.files}</span>
                </button>
                {picked === r.name && (
                  <div className="flex items-center gap-2 pl-3 pb-1.25">
                    <button onClick={() => copy(url)} data-testid="sidebar-github-copy" className="flex items-center gap-1 t-micro text-gray-400 hover:text-white">
                      <Copy size={11} />
                      {copied === url ? 'Copied' : 'Copy link'}
                    </button>
                    <a href={url} target="_blank" rel="noopener noreferrer" data-testid="sidebar-github-open" className="flex items-center gap-1 t-micro text-gray-400 hover:text-white">
                      <ExternalLink size={11} />
                      Open in browser
                    </a>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
