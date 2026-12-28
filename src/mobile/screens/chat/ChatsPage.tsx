/**
 * C1 Chats. Route /chats, root of the tab Chat, strand 1 (Chat core).
 *
 * Large title with the Cloud switch (slot of strand 5), the segment
 * "On this phone" / "Remote desktop" (the second one shows the slot of strand
 * 6), the search, the list, and the fixed action "New chat".
 */
import { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CloudUpload, Ellipsis, Folder, Pencil, Pin, Plus, Search, Star, Trash2 } from 'lucide-react'
import type { Conversation } from '../../../types/chat'
import { conversationModel } from '../../../lib/conversation-model'
import { ORIGIN_LABEL } from '../../../lib/chat-origin'
import { isUnsynced } from '../../../lib/sync/engine'
import { syncNow } from '../../../lib/sync/auto'
import { useChatStore } from '../../../stores/chatStore'
import { useGenerationStore } from '../../../stores/generationStore'
import { useModelStore } from '../../../stores/modelStore'
import { useProjectStore, sortProjects } from '../../../stores/projectStore'
import { useSyncStore } from '../../../stores/syncStore'
import { PageContext } from '../../nav/context'
import { AccountSync } from './parts/AccountSync'
import { GithubFold } from './parts/GithubFold'
import { SpaceBackground } from './parts/SpaceBackground'
import { nav, useChatsSegment } from '../../nav'
import { CHAT_STRINGS } from '../../strings/chat'
import { useFootScrolls } from '../../ui/screen-shape'
import { Button, EmptyState, ErrorState, Field, Fold, IconButton, ListGroup, Notice, RootPage, Row, Segmented, SkeletonRows, Sparse, toast } from '../../ui'
import { RemoteHome } from '../remote/RemoteHome'
import { remoteDesktopOffered } from '../../policy/gates'
import { VersionButton } from './parts/VersionButton'
import { CloudSwitch } from '../settings/cloud/CloudSwitch'
import { useChatsUnreadable } from '../../lib/storage-alerts'
import { useBackupFound } from './parts/adapters/backup-found'
import { dismissRescueHint, lookForRescue, restoreFromHint, useRescueHint } from './parts/adapters/chat-rescue-hint'
import { installDeletionNote } from '../../../lib/chat-deletion-note'
import './parts/chat.css'
import { chatModelLabel } from './parts/model-name'
import { useChatsHydrated } from './parts/hooks'
import { chatTitleShown, matchChats, phoneChats, previewLine, relativeTime } from './parts/logic/chat-list'
import { installChatPreload } from './parts/preload'
import { installCatalogueFacts } from './parts/model-name'
import { installThinkingDefault } from './parts/thinking-default'
import { useLongPress } from './parts/useLongPress'

/** This build has no Remote desktop tab on the chat list. */
const REMOTE_TAB_SHOWN = false as boolean

const S = CHAT_STRINGS.list

// The first screen of the app: from here on the logic layer knows how much room this phone has
// for the model it loads ahead at the start (parts/preload.ts).
installChatPreload()
// The catalogue of the phone knows which of its models think (parts/model-name.ts).
installCatalogueFacts()
installThinkingDefault()
// A chat that leaves the list from here on was deleted on purpose: the restore from the backup does not offer it (C46).
installDeletionNote()


function ChatRow(props: { chat: Conversation; answering: boolean; model: string; now: number }) {
  const { chat, answering, model, now } = props
  const title = chatTitleShown(chat)
  const openMenu = () => nav.openSheet('chat-menu', { chatId: chat.id })
  // A long press opens the menu. The tap that ends the same press must not open the chat as well.
  const held = useRef(false)
  const press = useLongPress(() => {
    held.current = true
    openMenu()
  })
  return (
    <div className="m-rowwrap" data-testid="m-chats-item" data-m-id={chat.id} data-state={answering ? 'answering' : 'idle'} data-el="C1.4" {...press} onPointerDown={(event) => {
      held.current = false
      press.onPointerDown(event)
    }}>
      <Row
        title={title}
        chevron={false}
        subtitle={
          <>
            <span className="m-chat-row-sub">{previewLine(chat)}</span>
            <span className="m-chat-row-meta">
              {chat.pinned ? <Pin size={12} aria-label="Pinned" /> : null}
              {chat.favorite ? <Star size={12} aria-label="Favorite" /> : null}
              {answering ? <span className="m-chat-row-live">{S.answering}</span> : null}
              {chat.origin ? <span data-testid="m-chats-item-origin">{ORIGIN_LABEL[chat.origin]}</span> : null}
              {model ? <span>{model}</span> : null}
              <span>{relativeTime(chat.updatedAt, now)}</span>
            </span>
          </>
        }
        onPress={() => {
          if (held.current) {
            held.current = false
            return
          }
          nav.push('/chat/:id', { id: chat.id })
        }}
        testid="m-chats-open"
      />
      <IconButton icon={Ellipsis} label={S.moreFor(title)} onPress={openMenu} testid="m-chats-item-more" el="C1.5" />
    </div>
  )
}

export default function ChatsPage() {
  const hydrated = useChatsHydrated()
  const conversations = useChatStore((s) => s.conversations)
  const generating = useGenerationStore((s) => s.generating)
  const models = useModelStore((s) => s.models)
  // Kept by the scaffold (nav/chats-segment.ts): it survives leaving the tab, and other pages can lead here.
  const storedSegment = useChatsSegment((s) => s.segment)
  // Store switch remoteDesktop: without it there is no second segment, and the control is not drawn.
  // This build has no Remote desktop tab: the phone chats with the Pi at home (Home AI). The segment stays on the phone.
  const remoteOffered = REMOTE_TAB_SHOWN && remoteDesktopOffered()
  const segment = remoteOffered ? storedSegment : 'phone'
  const setSegment = useChatsSegment((s) => s.setSegment)
  const [query, setQuery] = useState('')
  const [searchChats, setSearchChats] = useState(true)
  const [searchProjects, setSearchProjects] = useState(true)
  // Chats and projects are folded every time the page is brought up (back from a chat, another tab, the app).
  const [listOpen, setListOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [recentProjectsOpen, setRecentProjectsOpen] = useState(false)
  const [githubOpen, setGithubOpen] = useState(false)
  const [unsyncedOpen, setUnsyncedOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  const [openProjectId, setOpenProjectId] = useState<string | null>(null)
  const projects = useProjectStore((s) => s.projects)
  const syncToken = useSyncStore((s) => s.token)
  const synced = useSyncStore((s) => s.synced)
  const unsyncedChats = useMemo(
    () => (syncToken ? conversations.filter((c) => c.mode !== 'remote' && isUnsynced('chat', c.id, c.updatedAt, { synced })) : []),
    [syncToken, conversations, synced],
  )
  const unsyncedProjects = useMemo(
    () => (syncToken ? projects.filter((p) => isUnsynced('project', p.id, p.updatedAt, { synced })) : []),
    [syncToken, projects, synced],
  )
  const pushNow = () => {
    setSyncing(true)
    setSyncMsg('')
    void syncNow().then((r) => {
      setSyncing(false)
      if (r) setSyncMsg(S.unsyncedSynced(r.pushed))
    })
  }
  const createProject = () => {
    void nav.prompt({ title: S.newProjectTitle, confirmLabel: S.save, field: { label: S.newProjectField }, testid: 'new-project' }).then((name) => {
      if (name === null) return
      const clean = name.trim()
      if (!clean) return
      useProjectStore.getState().addProject(clean)
      setProjectsOpen(true)
      toast(S.projectCreated, { testid: 'project-created' })
    })
  }
  const renameProject = (id: string, current: string) => {
    void nav.prompt({ title: S.renameProjectTitle, confirmLabel: S.save, field: { label: S.renameProjectField, initial: current }, testid: 'rename-project' }).then((name) => {
      if (name === null) return
      const clean = name.trim()
      if (!clean) return
      useProjectStore.getState().renameProject(id, clean)
      toast(S.projectRenamed, { testid: 'project-renamed' })
    })
  }
  const deleteProject = (id: string) => {
    void nav.confirm({ title: S.deleteProjectTitle, text: S.deleteProjectText, confirmLabel: S.deleteProjectConfirm, tone: 'danger', testid: 'delete-project' }).then((yes) => {
      if (!yes) return
      useProjectStore.getState().deleteProject(id)
      if (openProjectId === id) setOpenProjectId(null)
      toast(S.projectDeleted, { testid: 'project-deleted' })
    })
  }
  const page = useContext(PageContext)
  const place = page?.place ?? 'top'
  useEffect(() => {
    if (place !== 'top') return
    const fold = () => {
      setListOpen(false)
      setProjectsOpen(false)
      setRecentProjectsOpen(false)
      setGithubOpen(false)
      setUnsyncedOpen(false)
      setOpenProjectId(null)
    }
    fold()
    const onShow = () => {
      if (document.visibilityState === 'visible') fold()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [place])
  const deferredQuery = useDeferredValue(query)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const chats = useMemo(() => phoneChats(conversations), [conversations])
  // Recent projects are ranked by their most recently updated chat, not creation
  // order, so active work is always one tap away. Empty projects stay in Projects.
  const recentProjects = useMemo(() => {
    const activity = new Map<string, { chats: Conversation[]; updatedAt: number }>()
    for (const chat of chats) {
      if (!chat.projectId) continue
      const entry = activity.get(chat.projectId) ?? { chats: [], updatedAt: 0 }
      entry.chats.push(chat)
      entry.updatedAt = Math.max(entry.updatedAt, chat.updatedAt)
      activity.set(chat.projectId, entry)
    }
    return projects
      .flatMap((project) => {
        const recent = activity.get(project.id)
        return recent ? [{ project, chats: recent.chats, updatedAt: recent.updatedAt }] : []
      })
      .sort((a, b) => {
        if (!!a.project.pinned !== !!b.project.pinned) return a.project.pinned ? -1 : 1
        if (!!a.project.favorite !== !!b.project.favorite) return a.project.favorite ? -1 : 1
        return b.updatedAt - a.updatedAt
      })
      .slice(0, 5)
  }, [projects, chats])
  const shown = useMemo(() => (searchChats ? matchChats(chats, deferredQuery) : []).sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
    if (!!a.favorite !== !!b.favorite) return a.favorite ? -1 : 1
    return b.updatedAt - a.updatedAt
  }), [chats, deferredQuery, searchChats])
  const shownProjects = useMemo(() => {
    const words = deferredQuery.toLowerCase().split(/\\s+/).filter(Boolean)
    if (!searchProjects || words.length === 0) return []
    return sortProjects(projects).filter((project) => words.every((word) => project.name.toLowerCase().includes(word)))
  }, [projects, deferredQuery, searchProjects])
  // Not read is not empty: no "no chats yet", no restore offer, no new chat that could not be saved (F11).
  const unreadable = useChatsUnreadable()
  const rescue = useRescueHint()
  useEffect(() => {
    void lookForRescue()
  }, [])
  const showRescue = segment === 'phone' && hydrated && !unreadable && rescue.count > 0
  // The hint carries the restore itself; the quiet link of the empty list would be a second way to the same.
  const backupFound = useBackupFound(hydrated && chats.length === 0 && !unreadable) && !showRescue
  const restoreRescue = async () => {
    const { outcome, added } = await restoreFromHint()
    if (outcome === 'restored') toast(S.rescueDone(added), { testid: 'm-chats-rescue-done' })
    else toast(outcome === 'not-saved' ? S.rescueNotSaved : S.rescueFailed, { tone: 'error', testid: 'm-chats-rescue-error' })
  }
  const newChat = () => nav.push('/chat/:id', { id: 'new' })
  const searching = query.trim().length > 0
  // On a page too low for a fixed footer (a phone on its side) "New chat" stands at the end of the list; the
  // header carries the same action so it is one tap away (finding N8 of the Android review).
  const footScrolls = useFootScrolls()
  const canStart = segment === 'phone' && hydrated && !unreadable

  let list
  if (!hydrated) {
    list = <SkeletonRows rows={4} label={S.loading} testid="m-chats-loading" />
  } else if (unreadable && chats.length === 0) {
    list = (
      <Sparse>
        <ErrorState
          title={S.unreadableTitle}
          testid="m-chats-unreadable"
          el="C1.8"
          actions={
            <>
              <Button variant="primary" onPress={() => window.location.reload()} testid="m-chats-unreadable-retry" el="C1.8">
                {S.unreadableRetry}
              </Button>
              <Button onPress={() => nav.resetTo('settings', [{ route: '/settings/storage' }])} testid="m-chats-unreadable-storage" el="C1.8">
                {S.unreadableStorage}
              </Button>
            </>
          }
        >
          {unreadable.noSpace ? S.unreadableNoSpace : S.unreadableOther}
        </ErrorState>
      </Sparse>
    )
  } else if (chats.length === 0) {
    // Mark, title and one sentence in the middle, and when a backup with chats lies on the phone one quiet link under
    // them (C1.7). No second button for a new chat: the header carries it (round 57, David: a card and a large
    // button under the sentence sat off centre and were one action too many on a screen a new chat leads back to).
    list = (
      <EmptyState
        title={S.emptyTitle}
        testid="m-chats-empty"
        actions={
          backupFound ? (
            <Button variant="link" onPress={() => nav.resetTo('settings', [{ route: '/settings/data' }])} testid="m-chats-restore" el="C1.7">
              {S.restore}
            </Button>
          ) : undefined
        }
      >
        {S.emptyText}
      </EmptyState>
    )
  } else if (shown.length === 0 && shownProjects.length === 0) {
    list = (
      <EmptyState
        title={S.noMatch(query.trim())}
        icon={Search}
        testid="m-chats-nomatch"
        actions={
          <Button onPress={() => setQuery('')} testid="m-chats-nomatch-action">
            {S.clearSearch}
          </Button>
        }
      />
    )
  } else {
    list = (
      <div className="m-chat-fold">
      {searching && shownProjects.length > 0 ? (
        <ListGroup label="Projects" flat>
          {shownProjects.map((project) => (
            <Row
              key={project.id}
              icon={Folder}
              title={project.name}
              subtitle="Project"
              chevron={false}
              onPress={() => {
                setProjectsOpen(true)
                setRecentProjectsOpen(false)
                setOpenProjectId(project.id)
                setQuery('')
              }}
              testid="m-chats-search-project-result"
            />
          ))}
        </ListGroup>
      ) : null}
      {shown.length > 0 ? <Fold title={S.foldTitle} meta={`${shown.length}`} open={listOpen || searching} onToggle={setListOpen} testid="m-chats-fold">
        <div className="m-chat-list" data-testid="m-chats-list" data-m-count={shown.length}>
          <ListGroup label={S.groupLabel} flat>
            {shown.map((chat) => (
              <ChatRow key={chat.id} chat={chat} answering={!!generating[chat.id]} model={chatModelLabel(models, conversationModel(chat))} now={now} />
            ))}
          </ListGroup>
        </div>
      </Fold> : null}
      </div>
    )
  }

  return (
    <RootPage
      title={S.title}
      screen="chats"
      flush
      actions={
        <>
          <VersionButton />
          <CloudSwitch />
          {canStart && chats.length === 0 ? (
            <IconButton icon={Plus} label={S.newChat} onPress={newChat} testid="m-chats-empty-new" el="C1.6" />
          ) : canStart && footScrolls ? (
            <IconButton icon={Plus} label={S.newChat} onPress={newChat} testid="m-chats-new-head" el="C1.6" />
          ) : null}
        </>
      }
      footer={
        // The main action of the page is its footer with chats and without: the footer never lies under the tab
        // bar, and where it has to scroll with the content the round button leads to it (ui/Page.tsx, round 16 F8).
        // Not while the chats could not be read: a new chat would be the first write over what is there.
        // With no chat yet the list is an empty state with the plus in the header (above): nothing else to do here.
        canStart && chats.length > 0 ? (
          <Button variant="primary" block icon={Plus} onPress={newChat} testid="m-chats-new" el="C1.6">
            {S.newChat}
          </Button>
        ) : undefined
      }
    >
      <SpaceBackground />
      <div className="m-chat-above">
      {segment === 'phone' && hydrated ? <AccountSync /> : null}
      {/* On a low phone at large text the bar scrolls sideways (chat.css); the layout check of the tests reads data-m-scroll-x. */}
      <div className="m-chat-tools" data-m-scroll-x="">
        {remoteOffered ? (
          <Segmented
            label={S.segmentLabel}
            look="tabs"
            value={segment}
            onChange={setSegment}
            options={[
              { value: 'phone', label: S.onPhone, testid: 'm-chats-segment-phone' },
              { value: 'remote', label: S.remote, testid: 'm-chats-segment-remote' },
            ]}
            testid="m-chats-segment"
            el="C1.2"
          />
        ) : null}
        {segment === 'phone' && hydrated && (chats.length > 0 || projects.length > 0) ? (
          <div className="min-w-0 flex-1">
            <Field label={S.search} hideLabel placeholder={S.search} type="search" icon={Search} clearable value={query} onChange={setQuery} testid="m-chats-search" el="C1.3" />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pt-2 text-xs" role="group" aria-label="Search in">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={searchChats} onChange={(event) => setSearchChats(event.target.checked)} data-testid="m-chats-search-scope-chats" />
                Chats
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={searchProjects} onChange={(event) => setSearchProjects(event.target.checked)} data-testid="m-chats-search-scope-projects" />
                Projects
              </label>
            </div>
          </div>
        ) : null}
      </div>
      {showRescue ? (
        <Notice
          title={S.rescueTitle(rescue.count)}
          testid="m-chats-rescue"
          actions={
            <>
              <Button compact variant="primary" busy={rescue.busy} onPress={() => void restoreRescue()} testid="m-chats-rescue-restore">
                {S.rescueRestore}
              </Button>
              <Button compact variant="quiet" onPress={dismissRescueHint} testid="m-chats-rescue-dismiss">
                {S.rescueNotNow}
              </Button>
            </>
          }
        >
          {S.rescueText(rescue.count)}
        </Notice>
      ) : null}
      {segment === 'phone' && hydrated ? <GithubFold open={githubOpen} onToggle={setGithubOpen} /> : null}
      {segment === 'phone' && hydrated ? (
        <div className="m-chat-fold">
          <Fold title="Recent projects" icon={Folder} meta={`${recentProjects.length}`} open={recentProjectsOpen} onToggle={setRecentProjectsOpen} testid="m-chats-recent-projects-fold">
            {recentProjects.length === 0 ? (
              <p className="m-chat-account-sub" data-testid="m-chats-recent-projects-empty">Projects with chats will appear here as you work on them.</p>
            ) : (
              <ListGroup label="Recent projects" flat>
                {recentProjects.map(({ project, chats: projectChats, updatedAt }) => {
                  const open = openProjectId === `recent:${project.id}`
                  return (
                    <div key={project.id}>
                      <Row
                        icon={Folder}
                        title={project.name}
                        value={relativeTime(updatedAt, now)}
                        chevron={false}
                        onPress={() => setOpenProjectId(open ? null : `recent:${project.id}`)}
                        testid="m-chats-recent-project"
                      />
                      {open ? (
                        <div className="m-chat-sub" data-testid="m-chats-recent-project-chats">
                          {[...projectChats].sort((a, b) => {
                  if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
                  if (!!a.favorite !== !!b.favorite) return a.favorite ? -1 : 1
                  return b.updatedAt - a.updatedAt
                }).map((chat) => (
                            <ChatRow key={chat.id} chat={chat} answering={!!generating[chat.id]} model={chatModelLabel(models, conversationModel(chat))} now={now} />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </ListGroup>
            )}
          </Fold>
        </div>
      ) : null}
      {segment === 'phone' && hydrated ? (
        <div className="m-chat-fold">
          <Fold title={S.projectsTitle} icon={Folder} meta={S.projectCount(projects.length)} open={projectsOpen} onToggle={setProjectsOpen} testid="m-chats-projects-fold">
            <Button variant="quiet" icon={Plus} compact onPress={createProject} testid="m-chats-new-project">{S.newProject}</Button>
            {projects.length === 0 ? (
              <p className="m-chat-account-sub" data-testid="m-chats-projects-empty">{S.noProjects}</p>
            ) : (
              <ListGroup label={S.projectsTitle} flat>
                {sortProjects(projects).map((p) => {
                  const own = chats.filter((c) => c.projectId === p.id)
                  const open = openProjectId === p.id
                  return (
                    <div key={p.id}>
                      <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                      <Row
                        icon={Folder}
                        title={p.name}
                        value={`${own.length}`}
                        chevron={false}
                        onPress={() => setOpenProjectId(open ? null : p.id)}
                        testid="m-chats-project"
                      />
                      </div>
                      <IconButton icon={Star} label={p.favorite ? 'Remove project favorite' : 'Favorite project'} onPress={() => useProjectStore.getState().toggleFavorite(p.id)} testid="m-chats-project-favorite" />
                      <IconButton icon={Pin} label={p.pinned ? 'Unpin project' : 'Pin project to top'} onPress={() => useProjectStore.getState().togglePin(p.id)} testid="m-chats-project-pin" />
                      <IconButton icon={Pencil} label="Rename project" onPress={() => renameProject(p.id, p.name)} testid="m-chats-project-rename" />
                      <IconButton icon={Trash2} label="Delete project" onPress={() => deleteProject(p.id)} testid="m-chats-project-delete" />
                      </div>
                      {open ? (
                        <div className="m-chat-sub" data-testid="m-chats-project-chats">
                          {own.length === 0 ? (
                            <p className="m-chat-account-sub">{S.projectNoChats}</p>
                          ) : (
                            own.map((chat) => (
                              <ChatRow key={chat.id} chat={chat} answering={!!generating[chat.id]} model={chatModelLabel(models, conversationModel(chat))} now={now} />
                            ))
                          )}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </ListGroup>
            )}
          </Fold>
        </div>
      ) : null}
      {segment === 'phone' && hydrated && syncToken ? (
        <div className="m-chat-fold">
          <Fold title={S.unsyncedTitle} icon={CloudUpload} meta={`${unsyncedChats.length + unsyncedProjects.length}`} open={unsyncedOpen} onToggle={setUnsyncedOpen} testid="m-chats-unsynced-fold">
            {unsyncedChats.length === 0 && unsyncedProjects.length === 0 ? (
              <p className="m-chat-account-sub" data-testid="m-chats-unsynced-empty">{S.unsyncedNone}</p>
            ) : (
              <>
                <Button variant="quiet" icon={CloudUpload} compact busy={syncing} onPress={pushNow} testid="m-chats-unsynced-sync">{syncing ? S.unsyncedSyncing : S.unsyncedSyncNow}</Button>
                {syncMsg ? <p className="m-chat-account-sub" data-testid="m-chats-unsynced-msg">{syncMsg}</p> : null}
                {unsyncedProjects.length > 0 ? (
                  <ListGroup label={S.projectsTitle} flat>
                    {sortProjects(unsyncedProjects).map((p) => (
                      <Row key={p.id} icon={Folder} title={p.name} chevron={false} testid="m-chats-unsynced-project" />
                    ))}
                  </ListGroup>
                ) : null}
                {unsyncedChats.length > 0 ? (
                  <ListGroup label={S.foldTitle} flat>
                    {unsyncedChats.map((chat) => (
                      <ChatRow key={chat.id} chat={chat} answering={!!generating[chat.id]} model={chatModelLabel(models, conversationModel(chat))} now={now} />
                    ))}
                  </ListGroup>
                ) : null}
              </>
            )}
          </Fold>
        </div>
      ) : null}
      {segment === 'phone' ? list : <RemoteHome />}
      {segment === 'phone' && searching && (shown.length > 0 || shownProjects.length > 0) ? <span className="m-sr" role="status">{`${shown.length}`}</span> : null}
      </div>
    </RootPage>
  )
}
