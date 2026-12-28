/**
 * Your GitHub repos on the Pi: a fold like Projects. Inside: the pull button, how it went, and the repos.
 * The Pi also pulls them by itself once a day.
 */
import { useState } from 'react'
import { Copy, ExternalLink, GitBranch, RefreshCw } from 'lucide-react'
import { useRepoSync } from '../../../../hooks/useRepoSync'
import { usePanelStore } from '../../../../stores/panelStore'
import { CHAT_STRINGS } from '../../../strings/chat'
import { SETTINGS_STRINGS } from '../../../strings/settings'
import { copyText } from '../../../platform'
import { COMMON } from '../../../strings/common'
import { Button, Fold, ListGroup, Row, toast } from '../../../ui'
import { askAndOpenLink } from '../../../ui/Markdown'

const S = CHAT_STRINGS.list
const T = SETTINGS_STRINGS.sync

export function GithubFold({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const repos = useRepoSync()
  const [picked, setPicked] = useState<string | null>(null)
  const checked = usePanelStore((s) => s.githubChecked)
  const toggleChecked = usePanelStore((s) => s.toggleGithubChecked)
  if (!repos.available) return null
  const anyChecked = repos.repos.some((r) => checked.includes(r.name))
  return (
    <div className="m-chat-fold">
      <Fold title={S.githubTitle} icon={GitBranch} meta={`${repos.repos.length}`} open={open} onToggle={onToggle} testid="m-chats-github-fold">
        <div className="m-chat-account">
          <div style={{ display: 'flex', gap: 'var(--m-s3)' }}>
            <Button compact icon={RefreshCw} busy={repos.running} disabled={!anyChecked} onPress={() => void repos.pull(checked.filter((n) => repos.repos.some((r) => r.name === n)))} testid="m-chats-github-selected" el="C1.9">
              {S.githubSelected}
            </Button>
            <Button compact icon={GitBranch} busy={repos.running} onPress={() => void repos.pull()} testid="m-chats-github" el="C1.9">
              {repos.running ? T.githubPulling : S.githubAll}
            </Button>
          </div>
          {repos.line ? <span className="m-chat-account-sub" data-testid="m-chats-github-line">{repos.line}</span> : null}
          <span className="m-chat-account-sub">{S.githubDaily}</span>
        </div>
        {repos.repos.length > 0 ? (
          <ListGroup label={S.githubTitle} flat>
            {repos.repos.flatMap((r) => {
              const url = `https://github.com/${r.name}`
              const rows = [
                <Row
                  key={r.name}
                  icon={GitBranch}
                  title={r.name.split('/').pop() ?? r.name}
                  value={`${r.files}`}
                  chevron={false}
                  onPress={() => setPicked(picked === r.name ? null : r.name)}
                  testid="m-chats-github-repo"
                  trailing={
                    <input
                      type="checkbox"
                      checked={checked.includes(r.name)}
                      onChange={() => toggleChecked(r.name)}
                      aria-label={S.githubCheckLabel(r.name)}
                      data-testid="m-chats-github-check"
                    />
                  }
                />,
              ]
              if (picked === r.name) {
                rows.push(
                  <Row key={`${r.name}-copy`} icon={Copy} title={S.githubCopy} chevron={false} testid="m-chats-github-copy"
                    onPress={() => void copyText(url).then((ok) => toast(ok ? COMMON.copied : COMMON.copyFailed, ok ? { testid: 'copied' } : { tone: 'error', testid: 'copy-failed' }))} />,
                  <Row key={`${r.name}-open`} icon={ExternalLink} title={S.githubOpen} subtitle={S.githubOpenSub} chevron={false} risk="leaves-app" testid="m-chats-github-open"
                    onPress={() => void askAndOpenLink(url)} />,
                )
              }
              return rows
            })}
          </ListGroup>
        ) : null}
      </Fold>
    </div>
  )
}
