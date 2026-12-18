// Talk to the Pi: it turns speech into text and text into speech.
// The page records, the Pi listens and speaks, the Home AI answers in between.

export interface PiVoiceTarget { serverUrl: string; token: string }
export interface PiTurn { role: 'user' | 'assistant'; content: string }

const base = (t: PiVoiceTarget) => t.serverUrl.replace(/\/+$/, '')
const auth = (t: PiVoiceTarget) => ({ Authorization: `Bearer ${t.token}` })

function failure(res: Response): Error {
  if (res.status === 401) return new Error('Your sign-in ran out. Sign in again in Settings.')
  if (res.status === 502) return new Error('The voice on the Pi is not answering right now.')
  return new Error(`The Pi answered ${res.status}.`)
}

export async function piVoiceAvailable(t: PiVoiceTarget, f: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await f(`${base(t)}/v1/ai/voice-status`, { headers: auth(t) })
    if (!res.ok) return false
    return !!((await res.json()) as { available?: boolean }).available
  } catch { return false }
}

export async function piTranscribe(t: PiVoiceTarget, audio: Blob, f: typeof fetch = fetch): Promise<string> {
  const res = await f(`${base(t)}/v1/ai/transcribe`, { method: 'POST', headers: { ...auth(t), 'Content-Type': audio.type || 'application/octet-stream' }, body: audio })
  if (!res.ok) throw failure(res)
  return String(((await res.json()) as { text?: string }).text ?? '').trim()
}

export async function piSpeak(t: PiVoiceTarget, text: string, voice?: string, f: typeof fetch = fetch): Promise<Blob> {
  const res = await f(`${base(t)}/v1/ai/speak`, { method: 'POST', headers: { ...auth(t), 'Content-Type': 'application/json' }, body: JSON.stringify({ text, ...(voice ? { voice } : {}) }) })
  if (!res.ok) throw failure(res)
  return res.blob()
}

/** Drop a model's visible thinking, which should not be read aloud. */
export function spokenText(reply: string): string {
  return reply.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').replace(/[*_`#]+/g, '').trim()
}

const SYSTEM = 'You are talking out loud. Answer in one to three short sentences of plain speech: no lists, no markdown, no emoji.'

/** Fresh facts from the web (through the Pi), as a few lines the answer can lean on. */
export async function piLookup(t: PiVoiceTarget, q: string, f: typeof fetch = fetch): Promise<string> {
  try {
    const res = await f(`${base(t)}/v1/search?q=${encodeURIComponent(q.slice(0, 200))}&n=4`, { headers: auth(t) })
    if (!res.ok) return ''
    const j = (await res.json()) as { results?: { title?: string; snippet?: string }[] }
    return (j.results ?? []).map((r) => `- ${r.title ?? ''}: ${r.snippet ?? ''}`).join('\n').slice(0, 1800)
  } catch { return '' }
}

export async function piAsk(t: PiVoiceTarget, model: string, history: PiTurn[], facts = '', f: typeof fetch = fetch): Promise<string> {
  const res = await f(`${base(t)}/v1/ai/chat/completions`, {
    method: 'POST',
    headers: { ...auth(t), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, max_tokens: 160, messages: [{ role: 'system', content: facts ? `${SYSTEM}\nToday is ${new Date().toDateString()}. Use these fresh web results for current facts, and say so if they do not answer it:\n${facts}` : `${SYSTEM} If you are not sure of a fact, say you are not sure.` }, ...history.slice(-12)] }),
  })
  if (!res.ok) throw failure(res)
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return spokenText(String(j.choices?.[0]?.message?.content ?? ''))
}
