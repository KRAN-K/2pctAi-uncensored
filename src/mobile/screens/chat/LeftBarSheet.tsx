/**
 * The left side bar: your chats, filtered by project, and New chat. Sheet "chat-left-bar".
 * Tapping a chat closes the bar and opens it; the same stores as the desktop left bar.
 */
import { Plus } from 'lucide-react'
import { useChatStore } from '../../../stores/chatStore'
import { usePanelStore } from '../../../stores/panelStore'
import { useProjectStore } from '../../../stores/projectStore'
import { nav } from '../../nav'
import { CHAT_STRINGS } from '../../strings/chat'
import { Button, Chip, ChipGroup, Fold, List, Row, Sheet } from '../../ui'
import { chatTitleShown } from './parts/logic/chat-list'

const S = CHAT_STRINGS.bars

export default function LeftBarSheet() {
  const chats = useChatStore((s) => s.conversations)
  const projects = useProjectStore((s) => s.projects)
  const selected = useProjectStore((s) => s.selectedProjectId)
  const selectProject = useProjectStore((s) => s.selectProject)
  const showProjects = usePanelStore((s) => s.left.projects)
  const setLeft = usePanelStore((s) => s.setLeftSection)
  const shown = (selected ? chats.filter((c) => c.projectId === selected) : chats)
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60)

  const open = (id: string) => {
    nav.closeSheet()
    nav.push('/chat/:id', { id })
  }

  return (
    <Sheet
      side="left"
      title={S.leftTitle}
      footer={
        <Button variant="primary" block icon={Plus} onPress={() => open('new')} testid="m-bar-new-chat">
          {S.newChat}
        </Button>
      }
    >
      {showProjects && projects.length > 0 ? (
        <ChipGroup label={S.project}>
          <Chip selected={selected === null} onPress={() => selectProject(null)}>{S.allChats}</Chip>
          {projects.map((p) => (
            <Chip key={p.id} selected={selected === p.id} onPress={() => selectProject(p.id)}>{p.name}</Chip>
          ))}
        </ChipGroup>
      ) : null}
      {shown.length === 0 ? (
        <p className="m-hint">{S.noChats}</p>
      ) : (
        <List>
          {shown.map((c) => (
            <Row key={c.id} id={c.id} title={c.title ? chatTitleShown(c) : S.untitled} onPress={() => open(c.id)} testid="m-bar-chat" />
          ))}
        </List>
      )}
      <Fold title={S.customize}>
        <List>
          <Row title={S.partProjects} switch={{ checked: showProjects, onChange: (on) => setLeft('projects', on) }} />
        </List>
      </Fold>
    </Sheet>
  )
}
