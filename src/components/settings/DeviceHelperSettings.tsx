import { useState } from 'react'
import { DEFAULT_HELPER_URL, getHelperConfig, helperCall, saveHelperConfig, useDeviceApprovals } from '../../lib/device-helper'
import { toolRegistry } from '../../api/mcp/tool-registry'
import { registerDeviceTools } from '../../api/mcp/device-tools'

/** Settings (website and desktop app): connect the chat to the Device Helper running on this computer. */
export function DeviceHelperSettings() {
  const saved = getHelperConfig()
  const [url, setUrl] = useState(saved?.url ?? DEFAULT_HELPER_URL)
  const [token, setToken] = useState('')
  const [msg, setMsg] = useState('')
  const [connected, setConnected] = useState(!!saved)
  const sessionOn = useDeviceApprovals((s) => s.sessionOn)
  const setSession = useDeviceApprovals((s) => s.setSession)

  const connect = async () => {
    const t = token.trim() || saved?.token || ''
    if (!t) { setMsg('Paste the token first.'); return }
    const before = getHelperConfig()
    // Try the new details first, without keeping them. Only a success is saved, and a failure never touches what was saved before.
    saveHelperConfig({ url, token: t })
    try {
      const r = await helperCall<{ host: string; user: string }>('/v1/info')
      registerDeviceTools(toolRegistry)
      setConnected(true)
      setToken('')
      void navigator.storage?.persist?.().catch(() => undefined)
      setMsg(`Connected to ${r.host} as ${r.user}. The chat can read this computer now and asks before it changes anything.`)
    } catch (e) {
      saveHelperConfig(before)
      setConnected(!!before)
      setMsg(`${e instanceof Error ? e.message : String(e)}${before ? ' Your saved token was kept.' : ''}`)
    }
  }
  const test = async () => {
    setMsg('Testing...')
    try {
      const direct = await helperCall<{ content: string }>('/v1/read', { path: '/etc/hostname' })
      const viaChat = await toolRegistry.execute('file_read', { path: '/etc/hostname' }, 0)
      const hasDevice = !!toolRegistry.getToolByName('device_read')
      setMsg(`Helper read /etc/hostname: ${direct.content.trim()}. The chat's file_read tool says: ${viaChat.trim().slice(0, 120)}. device tools in this page: ${hasDevice ? 'yes' : 'no'}.`)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }
  const disconnect = () => {
    saveHelperConfig(null)
    setConnected(false)
    setSession(false)
    setMsg('Disconnected. Reload the page to take the chat tools away.')
  }

  return (
    <div className="pt-3 mt-2 border-t border-white/10 space-y-2" data-testid="device-helper-settings">
      <div className="t-control font-medium text-gray-200">This computer</div>
      <p className="t-micro text-gray-500">Lets the chat read the files on the computer you are using. It asks before it creates, changes or runs anything. Needs the Device Helper installed on this computer.</p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Device Helper address" className="w-full bg-white/5 rounded-md px-2 py-1 t-control text-white focus:outline-none" />
      <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={connected ? 'Token saved. Paste a new one to replace it.' : 'Paste the token here'} aria-label="Device Helper token" data-testid="device-token" className="w-full bg-white/5 rounded-md px-2 py-1 t-control text-white focus:outline-none" />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void connect()} data-testid="device-connect" className="px-2 py-1 rounded-md bg-violet-500/30 t-micro text-white">{connected ? 'Test and save' : 'Connect'}</button>
        {connected && <button onClick={() => void test()} data-testid="device-test" className="px-2 py-1 rounded-md bg-white/10 t-micro text-white">Test reading a file</button>}
        {connected && <button onClick={disconnect} className="px-2 py-1 rounded-md bg-white/5 t-micro text-gray-300">Disconnect</button>}
        {connected && (
          <label className="flex items-center gap-1.5 t-micro text-gray-300">
            <input type="checkbox" checked={sessionOn} onChange={(e) => setSession(e.target.checked)} data-testid="device-session" className="accent-violet-400" />
            Let it work without asking, for this session
          </label>
        )}
      </div>
      {msg && <div className="t-micro text-gray-400" data-testid="device-msg">{msg}</div>}
    </div>
  )
}
