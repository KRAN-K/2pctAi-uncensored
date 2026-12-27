import { useMCPStore } from '../stores/mcpStore'
import { clients, connectMcpServer, inFlight } from './mcp-connect'

/**
 * Connects every configured MCP server at boot, so Apktool Studio, GitHub and
 * any other server the user added stay on for every chat and project without
 * a visit to Settings > Agent > MCP Servers first. `connectedServers` is not
 * persisted (a server process from a past run is gone), so without this a
 * server showed as off after every launch until the user reconnected it by
 * hand.
 */
export function startMcpAutoConnect(): void {
  const { servers } = useMCPStore.getState()
  for (const server of servers) {
    if (clients.has(server.id) || inFlight.has(server.id)) continue
    void connectMcpServer(server)
  }
}
