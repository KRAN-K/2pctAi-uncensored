import { describe, expect, it } from 'vitest'
import { parseJsonText, parseClaudeProjects } from '../parsers/chatbot-export'
import { importClaudeProjects, importedProjectId } from '../project-import'
import type { Project } from '../../stores/projectStore'
import type { Conversation } from '../../types/chat'

const sample = [
  {
    uuid: 'p1',
    name: 'Lock work',
    description: 'Keys and cores',
    prompt_template: 'Answer like a locksmith.',
    created_at: '2026-01-02T03:04:05Z',
    docs: [
      { uuid: 'd1', filename: 'cores.txt', content: 'Best core list', created_at: '2026-01-02T03:04:05Z' },
      { uuid: 'd2', filename: 'empty.txt', content: '   ' },
    ],
  },
]

describe('Claude projects file', () => {
  it('is read as projects, with the files that hold text', () => {
    const r = parseJsonText(JSON.stringify(sample))
    expect(r.conversations).toHaveLength(0)
    expect(r.projects).toHaveLength(1)
    expect(r.projects![0].docs.map(d => d.filename)).toEqual(['cores.txt'])
    expect(r.projects![0].instructions).toBe('Answer like a locksmith.')
  })
  it('does not take a chat for a project', () => {
    expect(parseClaudeProjects([{ uuid: 'c', name: 'x', chat_messages: [] }])).toHaveLength(0)
  })
})

function deps() {
  const projects: Project[] = []
  const notes: Record<string, string> = {}
  const chats: Conversation[] = []
  return {
    projects, notes, chats,
    d: {
      model: 'm',
      getProjects: () => projects,
      getChatIds: () => new Set(chats.map(c => c.id)),
      getNote: (id: string) => notes[id] ?? '',
      addProject: (p: Project) => { projects.push(p) },
      setNote: (id: string, t: string) => { notes[id] = t },
      addChats: (c: Conversation[]) => { chats.push(...c) },
      now: 1000,
    },
  }
}

describe('importClaudeProjects', () => {
  const parsed = parseClaudeProjects(sample)
  it('adds the project, its notes and one chat per file', () => {
    const x = deps()
    const r = importClaudeProjects(parsed, x.d)
    expect(r).toEqual({ projectsAdded: 1, projectsKept: 0, filesAdded: 1 })
    expect(x.projects[0].name).toBe('Lock work')
    expect(x.notes[importedProjectId(parsed[0])]).toContain('Answer like a locksmith.')
    expect(x.chats[0].projectId).toBe(importedProjectId(parsed[0]))
  })
  it('never overrides on a second import', () => {
    const x = deps()
    importClaudeProjects(parsed, x.d)
    x.notes[importedProjectId(parsed[0])] = 'my own words'
    const r = importClaudeProjects(parsed, x.d)
    expect(r).toEqual({ projectsAdded: 0, projectsKept: 1, filesAdded: 0 })
    expect(x.notes[importedProjectId(parsed[0])]).toBe('my own words')
    expect(x.chats).toHaveLength(1)
  })
})
