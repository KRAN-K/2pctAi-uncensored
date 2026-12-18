import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useModelStore } from '../../stores/modelStore'
import { displayModelName } from '../../api/providers/model-name'
import { piAsk, piSpeak, piTranscribe, piVoiceAvailable, type PiTurn } from '../../lib/sync/pi-voice'

type Phase = 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking'
const LABEL: Record<Phase, string> = {
  idle: 'Press Talk and speak.',
  listening: 'Listening… press Stop when you are done.',
  hearing: 'Reading what you said…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
}

/** Voice on the website: the Pi listens and speaks, one turn at a time. */
export function PiVoicePanel() {
  const token = useSyncStore((s) => s.token)
  const serverUrl = useSyncStore((s) => s.serverUrl)
  const model = useModelStore((s) => s.activeModel)
  const [phase, setPhase] = useState<Phase>('idle')
  const [turns, setTurns] = useState<PiTurn[]>([])
  const [error, setError] = useState('')
  const [available, setAvailable] = useState<boolean | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!token) return
    void piVoiceAvailable({ serverUrl, token }).then(setAvailable)
  }, [serverUrl, token])

  const turn = useCallback(async (blob: Blob) => {
    const t = { serverUrl, token }
    try {
      setPhase('hearing')
      const said = await piTranscribe(t, blob)
      if (!said) { setError('I did not hear anything. Try again, a little closer to the microphone.'); setPhase('idle'); return }
      const history: PiTurn[] = [...turns, { role: 'user', content: said }]
      setTurns(history)
      setPhase('thinking')
      const reply = await piAsk(t, displayModelName(model ?? ''), history)
      setTurns([...history, { role: 'assistant', content: reply }])
      if (!reply) { setPhase('idle'); return }
      setPhase('speaking')
      const url = URL.createObjectURL(await piSpeak(t, reply))
      const el = new Audio(url)
      audio.current = el
      el.onended = () => { URL.revokeObjectURL(url); setPhase('idle') }
      el.onerror = () => { setPhase('idle') }
      await el.play()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPhase('idle')
    }
  }, [model, serverUrl, token, turns])

  const start = async () => {
    setError('')
    audio.current?.pause()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream)
      chunks.current = []
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      r.onstop = () => {
        stream.getTracks().forEach((x) => x.stop())
        void turn(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' }))
      }
      r.start()
      rec.current = r
      setPhase('listening')
    } catch {
      setError('The microphone is blocked. Allow it for this page in the browser, then press Talk again.')
    }
  }
  const stop = () => rec.current?.stop()

  if (!token) return <p className="p-6 t-body text-gray-500">Sign in (Settings → Sign in and sync) to talk to the Pi.</p>
  if (available === false) return <p className="p-6 t-body text-gray-500">The voice on the Pi is not running yet.</p>

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center gap-4 p-4" data-testid="pi-voice">
      <div className="w-full max-w-xl flex-1 min-h-0 overflow-y-auto space-y-2">
        {turns.map((t, i) => (
          <p key={i} className={`t-body rounded-lg px-3 py-2 ${t.role === 'user' ? 'bg-white/5 text-right' : 'bg-white/10'}`}>{t.content}</p>
        ))}
      </div>
      {error && <p className="t-body text-red-400 text-center max-w-xl">{error}</p>}
      <p className="t-body text-gray-500">{LABEL[phase]}</p>
      {phase === 'listening' ? (
        <button type="button" onClick={stop} className="inline-flex items-center gap-2 h-12 px-8 rounded-full bg-red-500 text-white"><Square size={16} /> Stop</button>
      ) : (
        <button type="button" onClick={() => void start()} disabled={phase !== 'idle' && phase !== 'speaking'} className="inline-flex items-center gap-2 h-12 px-8 rounded-full bg-white/90 text-black disabled:opacity-50"><Mic size={16} /> Talk</button>
      )}
    </div>
  )
}
