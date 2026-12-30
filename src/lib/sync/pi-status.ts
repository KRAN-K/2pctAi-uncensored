// The Pi at home in one look: its models, its voice, its big drive.
import { fetchPiModels, type PiModel } from './pi-models'
import { piVoiceAvailable } from './pi-voice'

export interface PiOverview {
  models: PiModel[]
  voice: boolean
  diskTotal: number
  diskFree: number
}

export async function fetchPiOverview(serverUrl: string, token: string, f: typeof fetch = fetch): Promise<PiOverview> {
  const base = serverUrl.replace(/\/+$/, '')
  const [models, voice, disk] = await Promise.all([
    fetchPiModels(serverUrl, token, f).catch(() => [] as PiModel[]),
    piVoiceAvailable({ serverUrl, token }, f),
    f(`${base}/v1/ai/pi-status`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? (r.json() as Promise<{ disk_total?: number; disk_free?: number }>) : ({} as { disk_total?: number; disk_free?: number })))
      .catch(() => ({} as { disk_total?: number; disk_free?: number })),
  ])
  return { models, voice, diskTotal: Number(disk.disk_total ?? 0), diskFree: Number(disk.disk_free ?? 0) }
}
