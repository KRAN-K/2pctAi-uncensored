/**
 * Sheet "agent-mcp-form" (E8): add or edit one MCP server. Opened with
 * nav.openSheet('agent-mcp-form', { id }) to edit, or with no props to add
 * one. A phone only reaches a server by its web address, so unlike the
 * desktop panel there is no local-command form here.
 *
 * Shares the live connect/disconnect state with the desktop panel and the
 * auto-connect boot step (lib/mcp-connect.ts): editing or removing a server
 * here affects the very same running client, wherever it was started.
 */
import { useState } from 'react'
import { v4 as uuid } from 'uuid'
import { useMCPStore } from '../../../stores/mcpStore'
import { connectMcpServer, disconnectMcpServer, inFlight as sharedInFlight, rowErrorText } from '../../../lib/mcp-connect'
import { deleteMcpAuth, hasMcpAuth, parseHeaderLines, saveMcpAuth } from '../../../lib/mcp-secrets'
import { PLUGIN_CATALOG, type CatalogPlugin } from '../../../lib/mcp-catalog'
import { nav, useSheet } from '../../nav'
import { AGENT_STRINGS as T } from '../../strings/agent'
import { Button, Field, ListGroup, Notice, Row, SecretField, Sheet, TextArea, toast } from '../../ui'
import { Block, Hint } from '../settings/parts/layout'

const S = T.mcpServers

/** Web-address (http) plugins only: a phone cannot spawn a local command. */
const PHONE_PLUGINS = PLUGIN_CATALOG.filter((p) => p.transport === 'http')

export interface McpServerFormProps {
  id?: string
}

export default function McpServerFormSheet() {
  const { props, close } = useSheet<McpServerFormProps | undefined>()
  const editingId = props?.id
  const servers = useMCPStore((s) => s.servers)
  const connectedServers = useMCPStore((s) => s.connectedServers)
  const serverTools = useMCPStore((s) => s.serverTools)
  const serverErrors = useMCPStore((s) => s.serverErrors)
  const editingServer = editingId ? servers.find((s) => s.id === editingId) : undefined

  const [picked, setPicked] = useState(!!editingId)
  const [name, setName] = useState(editingServer?.name ?? '')
  const [url, setUrl] = useState(editingServer?.url ?? '')
  const [token, setToken] = useState('')
  const [headers, setHeaders] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const pickPlugin = (p: CatalogPlugin) => {
    setName(p.name)
    setUrl(p.url ?? '')
    setToken('')
    setPicked(true)
  }

  const isConnected = !!editingId && connectedServers.includes(editingId)
  const isConnecting = !!editingId && sharedInFlight.has(editingId)
  const tools = editingId ? (serverTools[editingId] ?? []) : []
  const rowError = editingId && !isConnected && !isConnecting ? serverErrors[editingId] : undefined

  const save = async () => {
    const trimmedName = name.trim()
    const trimmedUrl = url.trim()
    if (!trimmedName) { setError(S.nameNeeded); return }
    if (!/^https?:\/\/\S+$/i.test(trimmedUrl)) { setError(S.urlNeeded); return }
    setBusy(true)
    setError(null)
    try {
      const id = editingId ?? uuid()
      const typed = { token: token.trim() || undefined, headers: parseHeaderLines(headers) }
      let hasAuth = !!editingServer?.hasAuth
      if (hasMcpAuth(typed)) { await saveMcpAuth(id, typed); hasAuth = true }
      const fields = { name: trimmedName, transport: 'http' as const, url: trimmedUrl, hasAuth, command: '', args: [] as string[] }
      if (editingId) {
        if (connectedServers.includes(editingId) || sharedInFlight.has(editingId)) await disconnectMcpServer(editingId)
        useMCPStore.getState().updateServer(editingId, fields)
        toast(S.savedToast, { testid: 'mcp-form-saved' })
      } else {
        useMCPStore.getState().addServer({ id, ...fields, enabled: true })
        void connectMcpServer({ id, ...fields, enabled: true })
        toast(S.addedToast, { testid: 'mcp-form-added' })
      }
      close()
    } catch (err) {
      setError(err instanceof Error ? rowErrorText(err.message) : String(err))
    } finally {
      setBusy(false)
    }
  }

  const toggleConnect = async () => {
    if (!editingId || !editingServer) return
    setBusy(true)
    try {
      if (isConnected) await disconnectMcpServer(editingId)
      else await connectMcpServer(editingServer)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editingId) return
    const yes = await nav.confirm({ title: S.removeTitle, text: S.removeText, confirmLabel: S.removeConfirm, tone: 'danger', testid: 'mcp-form-remove' })
    if (!yes) return
    const hadAuth = !!editingServer?.hasAuth
    await disconnectMcpServer(editingId)
    useMCPStore.getState().removeServer(editingId)
    if (hadAuth) await deleteMcpAuth(editingId).catch(() => {})
    toast(S.removedToast, { testid: 'mcp-form-removed' })
    close()
  }

  return (
    <Sheet title={editingId ? (editingServer?.name ?? S.title) : S.add}>
      {!editingId && !picked ? (
        <>
          <Block lead>
            <Hint>{S.pluginPickerTitle}</Hint>
          </Block>
          <ListGroup testid="m-mcp-form-plugins">
            {PHONE_PLUGINS.map((p) => (
              <Row key={p.id} title={p.name} subtitle={p.blurb} onPress={() => pickPlugin(p)} testid="m-mcp-form-plugin" el="E8.1" />
            ))}
            <Row title={S.custom} onPress={() => setPicked(true)} testid="m-mcp-form-plugin-custom" el="E8.1" />
          </ListGroup>
        </>
      ) : (
        <>
          {editingId ? (
            <Block lead>
              <Row
                title={isConnected ? S.statusConnected : rowError ? S.statusError : isConnecting ? S.statusConnecting : S.statusOff}
                subtitle={isConnected && tools.length > 0 ? S.toolsCount(tools.length) : rowError}
                chevron={false}
                disabled={busy || isConnecting}
                onPress={() => void toggleConnect()}
                value={isConnected ? S.disconnect : S.connect}
                testid="m-mcp-form-status"
                el="E8.1"
              />
            </Block>
          ) : null}
          <Block>
            <Field label={S.nameLabel} value={name} onChange={setName} placeholder={S.namePlaceholder} testid="m-mcp-form-name" />
            <Field label={S.urlLabel} value={url} onChange={setUrl} placeholder={S.urlPlaceholder} type="url" inputMode="url" testid="m-mcp-form-url" />
            <SecretField label={S.tokenLabel} value={token} onChange={setToken} autoComplete="off" placeholder={S.tokenPlaceholder} kind="key" pasteLabel={S.tokenLabel} testid="m-mcp-form-token" />
            <TextArea label={S.headersLabel} value={headers} onChange={setHeaders} placeholder={S.headersPlaceholder} testid="m-mcp-form-headers" />
            <Hint>{S.keychainHint}</Hint>
            {error ? <Notice variant="error" testid="m-mcp-form-error">{error}</Notice> : null}
          </Block>
          <Block>
            <Button block variant="primary" onPress={() => void save()} busy={busy} testid="m-mcp-form-save" el="E8.1">
              {editingId ? S.saveEdit : S.save}
            </Button>
            {editingId ? (
              <Button block variant="danger" onPress={() => void remove()} disabled={busy} testid="m-mcp-form-remove" el="E8.1">
                {S.remove}
              </Button>
            ) : null}
          </Block>
        </>
      )}
    </Sheet>
  )
}
