import { describe, it, expect, beforeEach } from 'vitest'
import { useProjectStore, sortProjects } from '../projectStore'

describe('projectStore', () => {
  beforeEach(() => useProjectStore.setState({ projects: [], selectedProjectId: null }))

  it('adds a project with a trimmed name and a default kind', () => {
    const id = useProjectStore.getState().addProject('  Shop tools ')
    const p = useProjectStore.getState().projects.find((x) => x.id === id)!
    expect(p.name).toBe('Shop tools')
    expect(p.kind).toBe('normal')
    expect(p.pinned).toBe(false)
  })

  it('pins first, then oldest first', () => {
    const a = useProjectStore.getState().addProject('a')
    const b = useProjectStore.getState().addProject('b')
    useProjectStore.setState((s) => ({ projects: s.projects.map((p, i) => ({ ...p, createdAt: 1000 + i })) }))
    useProjectStore.getState().togglePin(b)
    expect(sortProjects(useProjectStore.getState().projects).map((p) => p.id)).toEqual([b, a])
    useProjectStore.getState().togglePin(b)
    expect(sortProjects(useProjectStore.getState().projects).map((p) => p.id)).toEqual([a, b])
  })

  it('switches kind both ways and keeps the folder', () => {
    const id = useProjectStore.getState().addProject('code', 'codebase', 'D:\\repo')
    useProjectStore.getState().setKind(id, 'normal')
    expect(useProjectStore.getState().projects[0].kind).toBe('normal')
    useProjectStore.getState().setKind(id, 'codebase')
    expect(useProjectStore.getState().projects[0]).toMatchObject({ kind: 'codebase', folder: 'D:\\repo' })
  })

  it('ignores an empty rename and clears the selection on delete', () => {
    const id = useProjectStore.getState().addProject('keep')
    useProjectStore.getState().renameProject(id, '   ')
    expect(useProjectStore.getState().projects[0].name).toBe('keep')
    useProjectStore.getState().selectProject(id)
    useProjectStore.getState().deleteProject(id)
    expect(useProjectStore.getState().selectedProjectId).toBeNull()
  })
})
