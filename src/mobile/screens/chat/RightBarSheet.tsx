/**
 * The right side bar: details of this chat (model, messages, project), its task plan, the
 * project's notes and the other chats of the project. Sheet "chat-right-bar".
 */
import { useChatStore } from '../../../stores/chatStore'
import { useModelStore } from '../../../stores/modelStore'
import { usePanelStore } from '../../../stores/panelStore'
import { useProjectStore } from '../../../stores/projectStore'
import { useTodoStore, type TodoItem } from '../../../stores/todoStore'
import { nav, useSheet } from '../../nav'
import { CHAT_STRINGS } from '../../strings/chat'
import { Fold, Heading, Hint, Row, List, Sheet, TextArea } from '../../ui'
import { chatTitleShown } from './parts/logic/chat-list'

const S = CHAT_STRINGS.bars
const NO_TODOS: TodoItem[] = []

export default function RightBarSheet() {
  const sheet = useSheet<{ chatId?: string } | undefined>()
  const chatId = sheet.props?.chatId ?? ''
  const chat = useChatStore((s) => s.conversations.find((c) => c.id === chatId))
  const chats = useChatStore((s) => s.conversations)
  const activeModel = useModelStore((s) => s.activeModel)
  const projects = useProjectStore((s) => s.projects)
  const projectId = chat?.projectId ?? useProjectStore.getState().selectedProjectId ?? ''
  const project = projects.find((p) => p.id === projectId)
  const todos = useTodoStore((s) => (chatId ? s.byConversation[chatId] : undefined)) ?? NO_TODOS
  const note = usePanelStore((s) => s.notes[projectId] ?? '')
  const setNote = usePanelStore((s) => s.setNote)
  const show = usePanelStore((s) => s.right)
  const setRight = usePanelStore((s) => s.setRightSection)
  const model = (chat?.model || activeModel || '').replace(/^[a-z0-9-]+::/, '')
  const inProject = projectId ? chats.filter((c) => c.projectId === projectId).slice(0, 30) : []

  return (
    <Sheet side="right" title={S.rightTitle}>
      {show.chat ? <><Heading>{S.details}</Heading>
      <List>
        <Row title={S.model} value={model || S.noModel} chevron={false} />
        <Row title={S.messages} value={String(chat?.messages.length ?? 0)} chevron={false} />
        <Row title={S.project} value={project?.name ?? S.none} chevron={false} />
      </List></> : null}
      {show.tasks ? <><Heading>{S.tasks}</Heading>
      {todos.length === 0 ? (
        <Hint>{S.noPlan}</Hint>
      ) : (
        <List>
          {todos.map((t, i) => (
            <Row key={i} title={`${t.status === 'completed' ? '✓ ' : t.status === 'in_progress' ? '→ ' : '○ '}${t.content}`} chevron={false} />
          ))}
        </List>
      )}
      </> : null}
      {show.notes ? <><Heading>{S.notes}</Heading>
      <TextArea label={S.notes} hideLabel value={note} onChange={(v) => setNote(projectId, v)} placeholder={project ? S.notesHint : S.notesHintNone} rows={5} /></> : null}
      {show.projectChats ? <><Heading>{S.projectChats}</Heading>
      {!projectId ? (
        <Hint>{S.pickProject}</Hint>
      ) : inProject.length === 0 ? (
        <Hint>{S.noneInProject}</Hint>
      ) : (
        <List>
          {inProject.map((c) => (
            <Row
              key={c.id}
              id={c.id}
              title={c.title ? chatTitleShown(c) : S.untitled}
              onPress={() => {
                nav.closeSheet()
                nav.push('/chat/:id', { id: c.id })
              }}
            />
          ))}
        </List>
      )}
      </> : null}
      <Fold title={S.customize}>
        <List>
          <Row title={S.partChat} switch={{ checked: show.chat, onChange: (on) => setRight('chat', on) }} />
          <Row title={S.partTasks} switch={{ checked: show.tasks, onChange: (on) => setRight('tasks', on) }} />
          <Row title={S.partNotes} switch={{ checked: show.notes, onChange: (on) => setRight('notes', on) }} />
          <Row title={S.partProjectChats} switch={{ checked: show.projectChats, onChange: (on) => setRight('projectChats', on) }} />
        </List>
      </Fold>
    </Sheet>
  )
}
