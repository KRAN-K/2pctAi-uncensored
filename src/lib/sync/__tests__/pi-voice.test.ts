import { describe, it, expect } from 'vitest'
import { piAsk, piSpeak, piTranscribe, piVoiceAvailable, spokenText } from '../pi-voice'

const T = { serverUrl: 'https://ai.2pct.app/', token: 'tok' }
const json = (o: unknown, status = 200) => (async () => new Response(JSON.stringify(o), { status })) as unknown as typeof fetch

describe('talking to the Pi', () => {
  it('strips thinking and markdown before speaking', () => {
    expect(spokenText('<think>hmm</think>**Hello** there')).toBe('Hello there')
    expect(spokenText('<think>never ends')).toBe('')
  })
  it('transcribes and returns text', async () => {
    let url = ''
    const f = (async (u: string) => { url = u; return new Response('{"text":" hi "}') }) as unknown as typeof fetch
    expect(await piTranscribe(T, new Blob(['a'], { type: 'audio/webm' }), f)).toBe('hi')
    expect(url).toBe('https://ai.2pct.app/v1/ai/transcribe')
  })
  it('reports availability and survives errors', async () => {
    expect(await piVoiceAvailable(T, json({ available: true }))).toBe(true)
    expect(await piVoiceAvailable(T, json({ available: false }))).toBe(false)
    expect(await piVoiceAvailable(T, (async () => { throw new Error('x') }) as unknown as typeof fetch)).toBe(false)
  })
  it('asks the model and speaks', async () => {
    expect(await piAsk(T, 'm', [{ role: 'user', content: 'hi' }], '', json({ choices: [{ message: { content: 'Hi!' } }] }))).toBe('Hi!')
    await expect(piSpeak(T, 'x', undefined, json({}, 502))).rejects.toThrow(/not answering/)
  })
})
