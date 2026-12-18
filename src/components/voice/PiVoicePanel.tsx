import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { useSyncStore } from '../../stores/syncStore'
import { useModelStore } from '../../stores/modelStore'
import { displayModelName } from '../../api/providers/model-name'
import { fetchPiModels, type PiModel } from '../../lib/sync/pi-models'
import { piLookup, piAsk, piSpeak, piTranscribe, piVoiceAvailable, type PiTurn } from '../../lib/sync/pi-voice'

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
  const [piModels, setPiModels] = useState<PiModel[]>([])
  const [chosen, setChosen] = useState('')
  const [timing, setTiming] = useState('')
  const [lookUp, setLookUp] = useState(true)
  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!token) return
    void piVoiceAvailable({ serverUrl, token }).then(setAvailable)
    // A voice chat wants a quick answer: start with the smallest model on the Pi.
    void fetchPiModels(serverUrl, token).then((m) => {
      setPiModels(m)
      const smallest = [...m].sort((a, b) => a.size - b.size)[0]
      if (smallest) setChosen((c) => c || smallest.name)
    }).catch(() => undefined)
  }, [serverUrl, token])

  const turn = useCallback(async (blob: Blob) => {
    const t = { serverUrl, token }
    try {
      setPhase('hearing')
      const t0 = performance.now()
      const said = await piTranscribe(t, blob)
      const t1 = performance.now()
      if (!said) { setError('I did not hear anything. Try again, a little closer to the microphone.'); setPhase('idle'); return }
      const history: PiTurn[] = [...turns, { role: 'user', content: said }]
      setTurns(history)
      setPhase('thinking')
      const facts = lookUp ? await piLookup(t, said) : ''
      const reply = await piAsk(t, chosen || displayModelName(model ?? ''), history, facts)
      const t2 = performance.now()
      setTurns([...history, { role: 'assistant', content: reply }])
      if (!reply) { setPhase('idle'); return }
      setPhase('speaking')
      const url = URL.createObjectURL(await piSpeak(t, reply))
      const el = new Audio(url)
      audio.current = el
      el.onended = () => { URL.revokeObjectURL(url); setPhase('idle') }
      el.onerror = () => { setPhase('idle') }
      await el.play()
      const sec = (a: number, b: number) => `${Math.round((b - a) / 1000)}s`
      setTiming(`Listening ${sec(t0, t1)} · thinking ${sec(t1, t2)} · voice ${sec(t2, performance.now())}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPhase('idle')
    }
  }, [chosen, lookUp, model, serverUrl, token, turns])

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
      {timing && <p className="text-[0.65rem] text-gray-500">{timing}</p>}
      <label className="text-[0.7rem] text-gray-500 flex items-center gap-2">
        <input type="checkbox" checked={lookUp} onChange={(e) => setLookUp(e.target.checked)} /> Look things up on the web first (slower, more accurate for news and scores)
      </label>
      {piModels.length > 1 && (
        <label className="text-[0.7rem] text-gray-500 flex items-center gap-2">Answering model
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} className="bg-transparent border border-gray-600 rounded px-2 py-1">
            {piModels.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
          </select>
        </label>
      )}
      {phase === 'listening' ? (
        <button type="button" onClick={stop} className="inline-flex items-center gap-2 h-12 px-8 rounded-full bg-red-500 text-white"><Square size={16} /> Stop</button>
      ) : (
        <button type="button" onClick={() => void start()} disabled={phase !== 'idle' && phase !== 'speaking'} className="inline-flex items-center gap-2 h-12 px-8 rounded-full bg-white/90 text-black disabled:opacity-50"><Mic size={16} /> Talk</button>
      )}
    </div>
  )
}
