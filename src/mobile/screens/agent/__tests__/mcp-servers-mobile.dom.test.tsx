// @vitest-environment jsdom
/**
 * The phone's MCP Servers page and add/edit sheet (E8): the same store the
 * desktop and website panels use (stores/mcpStore.ts, lib/mcp-connect.ts),
 * so a server added on any surface shows on every other. Only the web
 * address (http) form exists here: a phone cannot spawn a local command.
 *
 * Run: npx vitest run src/mobile/screens/agent/__tests__/mcp-servers-mobile.dom.test.tsx
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { MCPServerConfig, MCPToolDefinition } from '../../../../api/mcp/types'

// Removing a server asks nav.confirm, which otherwise waits on a Dialog host
// this page-only test never mounts. Always "yes", so Remove reaches the store.
vi.mock('../../../nav/api', async (orig) => ({
  ...(await orig<typeof import('../../../nav/api')>()),
  navApi: { ...(await orig<typeof import('../../../nav/api')>()).navApi, confirm: async () => true },
}))

const vault = new Map<string, unknown>()
vi.mock('../../../../lib/mcp-secrets', async (orig) => {
  const real = await orig<typeof import('../../../../lib/mcp-secrets')>()
  return {
    ...real,
    saveMcpAuth: vi.fn(async (id: string, auth: unknown) => { vault.set(id, auth) }),
    loadMcpAuth: vi.fn(async (id: string) => vault.get(id) ?? null),
    deleteMcpAuth: vi.fn(async (id: string) => { vault.delete(id) }),
  }
})

const httpStarts: { config: MCPServerConfig; auth: unknown }[] = []
vi.mock('../../../../api/mcp/http-client', () => ({
  MCPHttpClient: class {
    private config: MCPServerConfig
    constructor(config: MCPServerConfig, opts?: { auth?: unknown }) {
      this.config = config
      httpStarts.push({ config, auth: opts?.auth ?? null })
    }
    async connect(): Promise<MCPToolDefinition[]> {
      return [{
        name: 'repo_search', description: 'search', inputSchema: { type: 'object', properties: {}, required: [] },
        category: 'mcp', source: 'external', serverId: this.config.id,
      }]
    }
    async disconnect() {}
    async callTool() { return '' }
  },
}))

const { useMCPStore } = await import('../../../../stores/mcpStore')
const { toolRegistry } = await import('../../../../api/mcp')
const { SheetContext } = await import('../../../nav/context')
const McpServersPage = (await import('../McpServersPage')).default
const McpServerFormSheet = (await import('../McpServerFormSheet')).default

const flush = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve() })

function renderFormSheet(props?: { id?: string }) {
  const ctx = { entry: { kind: 'sheet', sheet: 'agent-mcp-form', props, sub: [], key: 's1' }, isTop: true, locked: false }
  return render(
    createElement(SheetContext.Provider, { value: ctx as never },
      createElement(McpServerFormSheet)),
  )
}

beforeEach(() => {
  vault.clear()
  httpStarts.length = 0
  useMCPStore.setState({ servers: [], connectedServers: [], serverTools: {}, serverErrors: {} })
})
afterEach(() => {
  cleanup()
  for (const s of useMCPStore.getState().servers) toolRegistry.unregisterServer(s.id)
})

describe('the phone MCP Servers list', () => {
  it('says there are none yet, and shows one added elsewhere', () => {
    render(createElement(McpServersPage))
    expect(screen.getByText(/No MCP servers yet/)).toBeTruthy()

    act(() => {
      useMCPStore.getState().addServer({
        id: 'gh', name: 'GitHub', transport: 'http', url: 'https://api.githubcopilot.com/mcp/', command: '', args: [], enabled: true, hasAuth: true,
      })
    })
    expect(screen.getByText('GitHub')).toBeTruthy()
    expect(screen.getByText('https://api.githubcopilot.com/mcp/')).toBeTruthy()
  })
})

describe('adding a server from the plugin picker', () => {
  it('lists only web-address plugins (no local command on a phone)', () => {
    renderFormSheet(undefined)
    expect(screen.getByText('GitHub')).toBeTruthy()
    expect(screen.getByText('Apktool Studio')).toBeTruthy()
    expect(screen.queryByText('Files')).toBeNull() // stdio-only plugin
    expect(screen.queryByText('Git')).toBeNull() // stdio-only plugin
  })

  it('picking GitHub fills the name and address, and saving connects it with the token', async () => {
    renderFormSheet(undefined)
    fireEvent.click(screen.getByText('GitHub'))
    expect((screen.getByPlaceholderText('My server') as HTMLInputElement).value).toBe('GitHub')
    fireEvent.change(screen.getByPlaceholderText('Paste the token'), { target: { value: 'ghp-1' } })
    fireEvent.click(screen.getByText('Add Server'))
    await flush()

    const [saved] = useMCPStore.getState().servers
    expect(saved).toMatchObject({ name: 'GitHub', transport: 'http', hasAuth: true, command: '', args: [] })
    expect(vault.get(saved.id)).toEqual({ token: 'ghp-1', headers: {} })
    expect(httpStarts[0]?.auth).toEqual({ token: 'ghp-1', headers: {} })
    expect(useMCPStore.getState().connectedServers).toEqual([saved.id])
  })

  it('will not save without a name or a valid address', () => {
    renderFormSheet(undefined)
    fireEvent.click(screen.getByText('Add your own'))
    fireEvent.click(screen.getByText('Add Server'))
    expect(screen.getByTestId('m-mcp-form-error').textContent).toMatch(/name/i)
    fireEvent.change(screen.getByPlaceholderText('My server'), { target: { value: 'Notes' } })
    fireEvent.change(screen.getByPlaceholderText('https://example.com/mcp'), { target: { value: 'not-a-url' } })
    fireEvent.click(screen.getByText('Add Server'))
    expect(screen.getByTestId('m-mcp-form-error').textContent).toMatch(/address/i)
    expect(useMCPStore.getState().servers).toHaveLength(0)
  })
})

describe('editing an existing server', () => {
  function seed() {
    useMCPStore.getState().addServer({ id: 'gh', name: 'GitHub', transport: 'http', url: 'https://api.githubcopilot.com/mcp/', command: '', args: [], enabled: true })
  }

  it('shows Off, connects from the status row, and shows the tool count', async () => {
    seed()
    renderFormSheet({ id: 'gh' })
    expect(screen.getByTestId('m-mcp-form-status').textContent).toContain('Off')
    fireEvent.click(screen.getByTestId('m-mcp-form-status'))
    await flush()
    expect(useMCPStore.getState().connectedServers).toEqual(['gh'])
    expect(screen.getByTestId('m-mcp-form-status').textContent).toMatch(/Connected/)
    expect(screen.getByTestId('m-mcp-form-status').textContent).toMatch(/1 tool/)
  })

  it('removing it disconnects, deletes the vault entry and takes it out of the store', async () => {
    seed()
    vault.set('gh', { token: 't', headers: {} })
    useMCPStore.getState().updateServer('gh', { hasAuth: true })
    renderFormSheet({ id: 'gh' })
    fireEvent.click(screen.getByTestId('m-mcp-form-status'))
    await flush()
    fireEvent.click(screen.getByTestId('m-mcp-form-remove'))
    await flush()
    // nav.confirm in a test environment resolves true without a dialog host.
    expect(useMCPStore.getState().servers).toHaveLength(0)
    expect(vault.has('gh')).toBe(false)
  })
})
