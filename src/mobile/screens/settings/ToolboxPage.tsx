/**
 * Toolbox. Route /settings/toolbox, page, strand 5 (Account, cloud, settings).
 *
 * Small tools that live on your own machines (a Pi, a server): each one a
 * name and an address, asked for once and kept on this phone only, one tap
 * to open in the system browser. Mirrors the desktop sidebar's Toolbox
 * (components/layout/SidebarToolbox.tsx) and shares its store
 * (stores/toolboxStore.ts), so a tool set up on one surface shows here too.
 */
import { useState } from 'react'
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { toolRegistry } from '../../../api/mcp'
import { BUILT_IN_TOOLS } from '../../../lib/toolbox'
import { useToolboxStore } from '../../../stores/toolboxStore'
import { nav } from '../../nav'
import { askAndOpenLink } from '../../ui/Markdown'
import { SETTINGS_STRINGS } from '../../strings/settings'
import { Button, Field, ListGroup, Notice, Page, Row } from '../../ui'
import { Block, Hint } from './parts/layout'

const S = SETTINGS_STRINGS.toolbox

const STUDIO_ID = 'apktool-studio'
const STUDIO_UPDATE_TOOL = 'studio_update_tool'
const STUDIO_CHECK_TOOL = 'studio_check_update'

export default function ToolboxPage() {
  const urls = useToolboxStore((s) => s.urls)
  const custom = useToolboxStore((s) => s.custom)
  const setUrl = useToolboxStore((s) => s.setUrl)
  const addCustom = useToolboxStore((s) => s.addCustom)
  const removeCustom = useToolboxStore((s) => s.removeCustom)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [addr, setAddr] = useState('')
  const [bad, setBad] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  const [updating, setUpdating] = useState(false)
  const [updateNote, setUpdateNote] = useState('')
  const [hasUpdate, setHasUpdate] = useState(false)

  // The one door for links (gates.test.ts): a Pi, a server, any address the
  // user typed in himself, so this asks first the same way a link found in
  // an answer does.
  const go = (url: string) => { void askAndOpenLink(url) }

  const startEdit = (id: string, current: string) => {
    setEditingId(id)
    setAddr(current)
    setBad(false)
  }
  const saveBuiltIn = (id: string) => {
    if (setUrl(id, addr)) { setEditingId(null); setBad(false) } else setBad(true)
  }
  const saveCustom = () => {
    if (addCustom(name, addr)) { setAdding(false); setName(''); setAddr(''); setBad(false) } else setBad(true)
  }
  const remove = async (id: string, label: string) => {
    const yes = await nav.confirm({ title: S.removeTitle, text: label, confirmLabel: S.removeConfirm, tone: 'danger', testid: 'toolbox-remove' })
    if (yes) removeCustom(id)
  }

  const studioHas = (tool: string) => toolRegistry.getAll().some((t) => t.name === tool)

  const checkStudio = async () => {
    if (updating) return
    if (!studioHas(STUDIO_CHECK_TOOL)) {
      setUpdateNote(studioHas(STUDIO_UPDATE_TOOL) ? S.studioTooOld : S.studioNotConnected)
      return
    }
    setUpdating(true)
    setUpdateNote(S.studioChecking)
    try {
      const out = (await toolRegistry.execute(STUDIO_CHECK_TOOL, {}, 0)).trim()
      setHasUpdate(/^UPDATE AVAILABLE/i.test(out))
      setUpdateNote(out.slice(0, 600) || S.studioNotConnected)
    } catch (e) {
      setUpdateNote(S.studioCheckFailed(e instanceof Error ? e.message : String(e)))
    } finally {
      setUpdating(false)
    }
  }
  const updateStudio = async () => {
    if (updating) return
    if (!studioHas(STUDIO_UPDATE_TOOL)) { setUpdateNote(S.studioNotConnected); return }
    setUpdating(true)
    setUpdateNote('')
    try {
      const out = await toolRegistry.execute(STUDIO_UPDATE_TOOL, {}, 0)
      setHasUpdate(false)
      setUpdateNote(out.trim().slice(0, 400) || S.studioUpdateDone)
    } catch (e) {
      setUpdateNote(S.studioUpdateFailed(e instanceof Error ? e.message : String(e)))
    } finally {
      setUpdating(false)
    }
  }

  return (
    <Page title={S.title} screen="settings-toolbox">
      <Block lead>
        <Hint>{S.intro}</Hint>
      </Block>

      <ListGroup title={S.groupBuiltIn} testid="m-toolbox-built-in">
        {BUILT_IN_TOOLS.map((t) => {
          const url = urls[t.id]
          return (
            <Row
              key={t.id}
              id={t.id}
              title={t.name}
              subtitle={url ?? t.about}
              value={url ? undefined : S.addressNotSet}
              onPress={() => (url ? go(url) : startEdit(t.id, ''))}
              testid="m-toolbox-row"
              el="E1.9"
              risk={url ? 'leaves-app' : undefined}
              trailing={
                <Button variant="link" compact onPress={() => startEdit(t.id, url ?? '')} testid={`m-toolbox-edit-${t.id}`} label={S.changeAddress}>
                  {S.changeAddress}
                </Button>
              }
            />
          )
        })}
      </ListGroup>

      {editingId ? (
        <Block testid="m-toolbox-edit-form">
          <Field label={S.addressLabel(BUILT_IN_TOOLS.find((t) => t.id === editingId)?.name ?? '')} value={addr} onChange={(v) => { setAddr(v); setBad(false) }} placeholder={BUILT_IN_TOOLS.find((t) => t.id === editingId)?.example ?? S.addressPlaceholderFallback} type="url" inputMode="url" error={bad ? S.badAddress : undefined} testid="m-toolbox-edit-field" />
          <Button variant="primary" onPress={() => saveBuiltIn(editingId)} testid="m-toolbox-edit-save">{S.save}</Button>
          <Button variant="quiet" onPress={() => setEditingId(null)} testid="m-toolbox-edit-cancel">{S.cancel}</Button>
        </Block>
      ) : null}

      {urls[STUDIO_ID] ? (
        <Block testid="m-toolbox-studio-update">
          <div style={{ display: 'flex', gap: 'var(--m-s3)' }}>
            <Button variant="quiet" icon={Search} compact onPress={() => void checkStudio()} busy={updating} testid="m-toolbox-studio-check">{S.checkUpdates}</Button>
            <Button variant={hasUpdate ? 'cloud' : 'quiet'} icon={RefreshCw} compact onPress={() => void updateStudio()} busy={updating} testid="m-toolbox-studio-update-btn">{S.updateStudio}</Button>
          </div>
          {updateNote ? <Notice variant="info" testid="m-toolbox-studio-note">{updateNote}</Notice> : null}
        </Block>
      ) : null}

      <ListGroup title={S.groupOwn} testid="m-toolbox-custom">
        {custom.map((t) => (
          <Row
            key={t.id}
            id={t.id}
            title={t.name}
            subtitle={t.url}
            onPress={() => go(t.url)}
            testid="m-toolbox-custom-row"
            risk="leaves-app"
            trailing={
              <Button variant="link" compact icon={Trash2} onPress={() => void remove(t.id, t.name)} testid={`m-toolbox-remove-${t.id}`} label={S.remove}>
                {S.remove}
              </Button>
            }
          />
        ))}
      </ListGroup>

      {adding ? (
        <Block testid="m-toolbox-add-form">
          <Field label={S.addNameLabel} value={name} onChange={setName} placeholder={S.addNamePlaceholder} testid="m-toolbox-add-name" />
          <Field label={S.addAddressLabel} value={addr} onChange={(v) => { setAddr(v); setBad(false) }} placeholder={S.addAddressPlaceholder} type="url" inputMode="url" error={bad ? S.addBad : undefined} testid="m-toolbox-add-address" />
          <Button variant="primary" onPress={saveCustom} testid="m-toolbox-add-save">{S.add}</Button>
          <Button variant="quiet" onPress={() => { setAdding(false); setBad(false) }} testid="m-toolbox-add-cancel">{S.cancel}</Button>
        </Block>
      ) : (
        <Block>
          <Button block icon={Plus} onPress={() => { setAdding(true); setName(''); setAddr(''); setBad(false) }} testid="m-toolbox-add">{S.add}</Button>
        </Block>
      )}
    </Page>
  )
}
