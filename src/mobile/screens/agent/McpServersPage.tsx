/**
 * E8 MCP Servers. Route /settings/mcp-servers, page, strand 2 (Agent and
 * knowledge). Reached from the Agent page's "MCP Servers" row.
 *
 * Lists every server (lib/mcp-connect.ts / stores/mcpStore.ts), the same
 * store the desktop and website panels use, so a server added on one surface
 * shows here too. A phone only reaches a server over a web address: there is
 * no local-command (stdio) form here, since a phone cannot spawn one.
 */
import { Plus } from 'lucide-react'
import { useMCPStore } from '../../../stores/mcpStore'
import { nav } from '../../nav'
import { AGENT_STRINGS as T } from '../../strings/agent'
import { Block, Hint } from '../settings/parts/layout'
import { Button, ListGroup, Page, Row } from '../../ui'

const S = T.mcpServers

export default function McpServersPage() {
  const servers = useMCPStore((s) => s.servers)
  const connectedServers = useMCPStore((s) => s.connectedServers)
  const serverTools = useMCPStore((s) => s.serverTools)
  const serverErrors = useMCPStore((s) => s.serverErrors)

  const statusOf = (id: string): string => {
    if (connectedServers.includes(id)) return S.statusConnected
    if (serverErrors[id]) return S.statusError
    return S.statusOff
  }

  return (
    <Page title={S.title} screen="settings-mcp-servers">
      <Block lead>
        <Hint>{S.intro}</Hint>
      </Block>
      {servers.length === 0 ? (
        <Block>
          <Hint>{S.none}</Hint>
        </Block>
      ) : (
        <ListGroup testid="m-mcp-servers-list">
          {servers.map((server) => {
            const connected = connectedServers.includes(server.id)
            const tools = serverTools[server.id] ?? []
            const value = connected && tools.length > 0 ? `${statusOf(server.id)} · ${S.toolsCount(tools.length)}` : statusOf(server.id)
            return (
              <Row
                key={server.id}
                id={server.id}
                title={server.name}
                subtitle={server.url}
                value={value}
                state={connected ? 'connected' : undefined}
                onPress={() => nav.openSheet('agent-mcp-form', { id: server.id })}
                testid="m-mcp-servers-row"
                el="E8.1"
              />
            )
          })}
        </ListGroup>
      )}
      <Block>
        <Button block icon={Plus} onPress={() => nav.openSheet('agent-mcp-form', undefined)} testid="m-mcp-servers-add" el="E8.1">
          {S.add}
        </Button>
      </Block>
    </Page>
  )
}
