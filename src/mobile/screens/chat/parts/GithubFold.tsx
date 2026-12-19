/**
 * Your GitHub repos on the Pi: a fold like Projects. Inside: the pull button, how it went, and the repos.
 * The Pi also pulls them by itself once a day.
 */
import { GitBranch } from 'lucide-react'
import { useRepoSync } from '../../../../hooks/useRepoSync'
import { CHAT_STRINGS } from '../../../strings/chat'
import { SETTINGS_STRINGS } from '../../../strings/settings'
import { Button, Fold, ListGroup, Row } from '../../../ui'

const S = CHAT_STRINGS.chats
const T = SETTINGS_STRINGS.sync

export function GithubFold({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const repos = useRepoSync()
  if (!repos.available) return null
  return (
    <div className="m-chat-fold">
      <Fold title={S.githubTitle} icon={GitBranch} meta={`${repos.repos.length}`} open={open} onToggle={onToggle} testid="m-chats-github-fold">
        <div className="m-chat-account">
          <Button compact icon={GitBranch} busy={repos.running} onPress={() => void repos.pull()} testid="m-chats-github" el="C1.9">
            {repos.running ? T.githubPulling : T.github}
          </Button>
          {repos.line ? <span className="m-chat-account-sub" data-testid="m-chats-github-line">{repos.line}</span> : null}
          <span className="m-chat-account-sub">{S.githubDaily}</span>
        </div>
        {repos.repos.length > 0 ? (
          <ListGroup label={S.githubTitle} flat>
            {repos.repos.map((r) => (
              <Row key={r.name} icon={GitBranch} title={r.name.split('/').pop() ?? r.name} value={`${r.files}`} chevron={false} testid="m-chats-github-repo" />
            ))}
          </ListGroup>
        ) : null}
      </Fold>
    </div>
  )
}
