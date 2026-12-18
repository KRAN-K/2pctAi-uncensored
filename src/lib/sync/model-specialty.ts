// What a model on the Pi is for, read from its name, so the Models page can say "Code" next to a coder.

export type Specialty = 'Code' | 'Chat' | 'Vision' | 'Reasoning' | 'Uncensored'

export interface ModelNote {
  tags: Specialty[]
  /** One line a person can read: what to use it for. */
  blurb: string
}

const has = (name: string, re: RegExp) => re.test(name.toLowerCase())

/** Tags and a one-line description for a model name such as `huihui_ai/qwen2.5-coder-abliterate:14b`. */
export function modelNote(name: string, parameters = ''): ModelNote {
  const tags: Specialty[] = []
  if (has(name, /coder|code|codestral|starcoder|deepseek-coder/)) tags.push('Code')
  if (has(name, /llava|vision|-vl|minicpm-v|moondream/)) tags.push('Vision')
  if (has(name, /deepseek-r1|qwq|reason|thinking/)) tags.push('Reasoning')
  if (has(name, /abliterat|uncensor|heretic|obliterat|dolphin/)) tags.push('Uncensored')
  if (!tags.some((t) => t === 'Code' || t === 'Vision' || t === 'Reasoning')) tags.push('Chat')
  const size = (parameters.match(/(\d+(?:\.\d+)?)\s*b/i)?.[1] ?? name.match(/[:-](\d+(?:\.\d+)?)b/i)?.[1]) ?? ''
  const small = size !== '' && Number(size) <= 8
  const parts: string[] = []
  if (tags.includes('Code')) parts.push('Writes and explains code, fixes bugs, reads a code base.')
  else if (tags.includes('Vision')) parts.push('Looks at pictures and describes them.')
  else if (tags.includes('Reasoning')) parts.push('Works problems out step by step.')
  else parts.push('General questions and everyday chat.')
  if (tags.includes('Uncensored')) parts.push('Refusals removed.')
  if (size) parts.push(small ? 'Faster, less deep.' : 'Slower, better answers.')
  return { tags, blurb: parts.join(' ') }
}

/** The one word to show next to a model: Code, Vision, Reasoning, or Chat. */
export function mainSpecialty(name: string): Specialty {
  return modelNote(name).tags.find((t) => t !== 'Uncensored') ?? 'Chat'
}
