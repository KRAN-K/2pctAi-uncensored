import { useMCPStore } from '../stores/mcpStore'
import { toolRegistry } from '../api/mcp'
import { isHttpServer, type MCPServerConfig, type MCPToolDefinition, type ToolArgs } from '../api/mcp/types'
import { loadMcpAuth } from './mcp-secrets'
import type { McpRouteInfo } from '../api/mcp/stdio-sandbox'

/**
 * What a caller needs of a client, whichever way it reaches its server: the
 * stdio one (external-client.ts) or the URL one (http-client.ts). Shared
 * with the settings panel, which has its own copy of this shape (the two
 * classes satisfy it structurally; tsc checks that at each `new`).
 */
export interface ServerClient {
  connect(): Promise<MCPToolDefinition[]>
  callTool(name: string, args: ToolArgs): Promise<string>
  disconnect(): Promise<void>
  /** The stdio client only: the way its running server was started. */
  startedRoute?(): McpRouteInfo | null
}

/** Connects still in flight, one per server (see the doc on inFlight below). */
export interface ConnectAttempt { client: ServerClient | null }

// Active client instances, and connects still in their handshake. Module-level
// so a server started before the settings panel is ever opened (auto-connect
// at boot) and one started from the panel share the same live set: a second
// Connect, from either caller, never spawns a second process for the same
// server, and Remove/Disconnect from the panel stops a client that auto-connect
// started.
export const clients = new Map<string, ServerClient>()
export const inFlight = new Map<string, ConnectAttempt>()

/** The row's error without the "Failed to connect to MCP server "x": " prefix. */
export function rowErrorText(message: string): string {
  return message.replace(/^Failed to connect to MCP server "[^"]*":\s*/, '')
}

/**
 * Connects one server and registers its tools, unless it is already
 * connected or a connect for it is already in flight. Safe to call from
 * boot code or from the settings panel; both share the same maps above.
 */
export async function connectMcpServer(
  server: MCPServerConfig,
  opts?: { onProgress?: (note: string | null) => void }
): Promise<void> {
  if (inFlight.has(server.id) || clients.has(server.id)) return
  const { setConnected, setServerTools, setServerError, clearServerTools } = useMCPStore.getState()
  const attempt: ConnectAttempt = { client: null }
  inFlight.set(server.id, attempt)
  const current = () =>
    inFlight.get(server.id) === attempt && useMCPStore.getState().servers.some((s) => s.id === server.id)
  setServerError(server.id, null)
  try {
    const onExit = (id: string) => {
      if (!attempt.client || clients.get(id) !== attempt.client) return
      toolRegistry.unregisterServer(id)
      setConnected(id, false)
      clearServerTools(id)
      clients.delete(id)
      setServerError(id, 'The server stopped. Reconnect to start it again.')
    }
    const onProgress = (note: string | null) => opts?.onProgress?.(note)
    let client: ServerClient
    if (isHttpServer(server)) {
      const auth = server.hasAuth ? await loadMcpAuth(server.id).catch(() => null) : null
      const { MCPHttpClient } = await import('../api/mcp/http-client')
      if (!current()) return
      client = new MCPHttpClient(server, { onExit, onProgress, auth })
    } else {
      const { MCPExternalClient } = await import('../api/mcp/external-client')
      if (!current()) return
      client = new MCPExternalClient(server, { onExit, onProgress })
    }
    attempt.client = client
    let tools: MCPToolDefinition[]
    try {
      tools = await client.connect()
    } catch (err) {
      if (current()) throw err
      return
    }
    if (!current()) {
      await client.disconnect().catch(() => {})
      return
    }
    clients.set(server.id, client)
    setConnected(server.id, true)
    setServerTools(server.id, tools)
    toolRegistry.registerExternal(
      server.id,
      tools,
      async (toolName, args) => client.callTool(toolName, args),
      server.name,
    )
  } catch (err) {
    setServerError(server.id, rowErrorText(err instanceof Error ? err.message : String(err)))
  } finally {
    if (inFlight.get(server.id) === attempt) inFlight.delete(server.id)
  }
}

/** Disconnects one server: stops an in-flight handshake, or a live client. */
export async function disconnectMcpServer(id: string): Promise<void> {
  const { setConnected, clearServerTools } = useMCPStore.getState()
  const attempt = inFlight.get(id)
  if (attempt) {
    inFlight.delete(id)
    await attempt.client?.disconnect().catch(() => {})
  }
  const client = clients.get(id)
  if (client) {
    clients.delete(id)
    await client.disconnect()
  }
  toolRegistry.unregisterServer(id)
  setConnected(id, false)
  clearServerTools(id)
}
