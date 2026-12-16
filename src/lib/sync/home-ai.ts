// Signing in also connects the Home AI: the server's models appear as one more
// provider, using this device's session token as the key. No code to type.
import { getProvider, prefixModelName } from '../../api/providers'
import { compatProviderId } from '../../api/providers/compat-id'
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
    if ((force || !models0.activeModel) && models.length > 0) {
      const first = (models[0] as { id?: string; name?: string }).id ?? (models[0] as { name?: string }).name
      if (first) models0.setActiveModel(prefixModelName(slot, first))
    }
    return models.length > 0
  } catch { return false /* offline or the Pi is off: the provider stays, models load when it is back */ }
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
