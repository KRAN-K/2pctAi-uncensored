// Signing in also connects the Home AI: the server's models appear as one more
// provider, using this device's session token as the key. No code to type.
import { isMobile } from '../device-kind'
import { getProvider, prefixModelName } from '../../api/providers'
import { compatProviderId } from '../../api/providers/compat-id'
import { usePanelStore } from '../../stores/panelStore'
import { useModelStore } from '../../stores/modelStore'
import { useProviderStore } from '../../stores/providerStore'

const SLUG = 'home-ai'

export function homeAiSlot() {
  return compatProviderId(SLUG)
}

/** Add (or refresh) the Home AI provider with this session token. When no model is active, the first one the Pi offers becomes active. */
export async function connectHomeAi(serverUrl: string, token: string, force = false): Promise<boolean> {
  const slot = homeAiSlot()
  if (!slot || !token) return false
  const base = `${serverUrl.replace(/\/+$/, '')}/v1`
  const store = useProviderStore.getState()
  if (store.providers[slot]?.baseUrl !== base) {
    if (!store.addCompatProvider({ slug: SLUG, name: 'Home AI', baseUrl: base, isLocal: false })) return false
  }
  useProviderStore.getState().setProviderApiKey(slot, token)
  useProviderStore.getState().setProviderConfig(slot, { enabled: true })
  try {
    const models = await getProvider(slot).listModels()
    const models0 = useModelStore.getState()
    if (models.length > 0) {
      const names = models.map((m) => (m as { id?: string; name?: string }).id ?? (m as { name?: string }).name).filter((n): n is string => !!n)
      // The model the person made the default wins at every start; otherwise the first the Pi offers, when none is active.
      let wanted = usePanelStore.getState().defaultPiModel
      if (!wanted) wanted = await fetchServerDefault(serverUrl, token) // nobody's own pick: the Pi's default for everyone
      // On the phone app the Pi's models come first: at every start a model from anywhere else gives way to the Pi's.
      const phoneElsewhere = isMobile() && !(models0.activeModel ?? '').startsWith(`${slot}::`)
      if (wanted && names.includes(wanted)) models0.setActiveModel(prefixModelName(slot, wanted))
      else if ((force || phoneElsewhere || !models0.activeModel) && names[0]) models0.setActiveModel(prefixModelName(slot, names[0]))
    }
    return models.length > 0
  } catch { return false /* offline or the Pi is off: the provider stays, models load when it is back */ }
}

/** The model the Pi offers everyone who has not chosen their own ('' when the Pi has none or is an older version). */
export async function fetchServerDefault(serverUrl: string, token: string): Promise<string> {
  try {
    const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/v1/ai/default`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return ''
    const j = (await res.json()) as { model?: string }
    return typeof j.model === 'string' ? j.model : ''
  } catch { return '' }
}

/** Make a model the default for everyone ('' puts the Pi's own back). Throws the Pi's sentence when it says no. */
export async function setServerDefault(serverUrl: string, token: string, model: string): Promise<string> {
  const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/v1/ai/default`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ model }),
  })
  const text = await res.text()
  if (!res.ok) {
    let detail = text
    try { detail = (JSON.parse(text) as { detail?: string }).detail ?? text } catch { /* plain text */ }
    throw new Error(detail || 'The Pi did not accept that.')
  }
  return (JSON.parse(text) as { model?: string }).model ?? model
}

/** Sign out: the key goes with the session. */
export function disconnectHomeAi(): void {
  const slot = homeAiSlot()
  if (!slot) return
  const st = useProviderStore.getState()
  if (!st.providers[slot]) return
  st.setProviderConfig(slot, { enabled: false })
  st.setProviderApiKey(slot, '')
}
