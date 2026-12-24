// The chat's hands on the computer it runs on, through the Device Helper (lib/device-helper.ts).
// Only registered on the website when a helper is set up. Reads are free; changes ask first.
import { askToChange, helperCall, helperConfigured } from '../../lib/device-helper'
import { isTauri } from '../in-tauri'
import type { MCPToolDefinition, ToolArgs } from './types'
import type { ToolRegistry } from './tool-registry'

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export const DEVICE_TOOL_DEFS: MCPToolDefinition[] = [
  {
    name: 'device_read',
    description: 'Read a text file anywhere on THIS computer (the one the chat runs on). Absolute path or ~/path. Optional offset (1-based line) and limit (lines).',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'File path' }, offset: { type: 'number', description: 'First line' }, limit: { type: 'number', description: 'Number of lines' } }, required: ['path'] },
    category: 'filesystem', source: 'builtin',
  },
  {
    name: 'device_list',
    description: 'List a folder on THIS computer: name, size, full path. recursive=true and a pattern like "*.py" are optional.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Folder path' }, recursive: { type: 'boolean', description: 'Go into subfolders' }, pattern: { type: 'string', description: 'Name pattern' } }, required: ['path'] },
    category: 'filesystem', source: 'builtin',
  },
  {
    name: 'device_search',
    description: 'Regex search inside the text files of a folder on THIS computer. Returns file, line and text.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Folder to search' }, pattern: { type: 'string', description: 'Regex' }, maxResults: { type: 'number', description: 'Most files to return' } }, required: ['path', 'pattern'] },
    category: 'filesystem', source: 'builtin',
  },
  {
    name: 'device_write',
    description: 'Create or fully replace a file on THIS computer with the given text. Makes missing folders. The person is asked first.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'File path' }, content: { type: 'string', description: 'The whole new text' } }, required: ['path', 'content'] },
    category: 'filesystem', source: 'builtin',
  },
  {
    name: 'device_mkdir',
    description: 'Create a folder (and any missing parents) on THIS computer. The person is asked first.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Folder path' } }, required: ['path'] },
    category: 'filesystem', source: 'builtin',
  },
  {
    name: 'device_run',
    description: 'Run a shell command (bash) on THIS computer and return its output. Use it to move, copy or delete files, install things, check the system. The person is asked first. At most 900 s.',
    inputSchema: { type: 'object', properties: { command: { type: 'string', description: 'The command' }, cwd: { type: 'string', description: 'Folder to run in (default: home)' }, timeout: { type: 'number', description: 'Seconds, at most 900' } }, required: ['command'] },
    category: 'terminal', source: 'builtin',
  },
  {
    name: 'device_apk_build',
    description: 'Build an Android app (a Gradle project) on THIS computer and return the path of the finished APK. Needs the Android tools installed (see the android-tools script). project = the folder with gradlew in it. variant = debug (default) or release. The person is asked first. Takes a few minutes.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Folder of the Android project (has gradlew)' }, variant: { type: 'string', description: 'debug or release' } }, required: ['project'] },
    category: 'terminal', source: 'builtin',
  },
]

const DENIED = 'The person said no, so nothing was changed. Ask what they want instead.'

interface ReadRes { path: string; encoding: string; bytes: number; truncated?: boolean; totalLines?: number; content: string }
interface ListRes { entries: { name: string; isDir: boolean; size: number; path: string }[]; truncated: boolean }
interface SearchRes { results: { file: string; matches: { line: number; text: string }[] }[]; truncated: boolean }
interface RunRes { exitCode: number; stdout: string; stderr: string; timedOut: boolean; cwd: string }

let homeCache: string | null = null
/** Models guess the home folder ("/home/user/..."). Point a guessed one at the real home folder of this computer. */
async function fixPath(p: unknown): Promise<unknown> {
  if (typeof p !== 'string') return p
  const m = /^(?:\/home\/(?:user|username|ubuntu|pi|your_username|yourusername)|\/Users\/(?:user|username))(\/.*)?$/.exec(p.trim())
  if (!m) return p
  if (!homeCache) {
    try { homeCache = (await helperCall<{ home: string }>('/v1/info')).home } catch { return p }
  }
  return `${homeCache}${m[1] ?? ''}`
}

async function guarded(fn: () => Promise<string>): Promise<string> {
  try { return await fn() } catch (e) { return `Error: ${e instanceof Error ? e.message : String(e)}` }
}

const RAW_EXECUTORS: Record<string, (args: ToolArgs) => Promise<string>> = {
  device_read: (a) => guarded(async () => {
    if (!str(a.path)) return 'device_read: `path` is required.'
    const r = await helperCall<ReadRes>('/v1/read', { path: a.path, offset: a.offset, limit: a.limit })
    if (r.encoding === 'binary') return `[binary file, ${r.bytes} bytes, not shown. This tool reads text only.]`
    const note = r.truncated ? `\n\n[only the first part of a ${r.bytes}-byte file is shown; use offset and limit to page]` : ''
    return r.content + note
  }),
  device_list: (a) => guarded(async () => {
    if (!str(a.path)) return 'device_list: `path` is required.'
    const r = await helperCall<ListRes>('/v1/list', { path: a.path, recursive: !!a.recursive, pattern: a.pattern || null })
    if (!r.entries.length) return 'Nothing there.'
    const lines = r.entries.map((e) => `${e.isDir ? '[DIR] ' : ''}${e.name} (${e.size} bytes)  ${e.path}`)
    return lines.join('\n') + (r.truncated ? '\n[list cut off; narrow the folder or pattern]' : '')
  }),
  device_search: (a) => guarded(async () => {
    if (!str(a.path) || !str(a.pattern)) return 'device_search: `path` and `pattern` are required.'
    const r = await helperCall<SearchRes>('/v1/search', { path: a.path, pattern: a.pattern, max_results: a.maxResults || 50 })
    if (!r.results.length) return 'No matches.'
    return r.results.map((x) => `${x.file}\n${x.matches.map((m) => `  L${m.line}: ${m.text}`).join('\n')}`).join('\n\n')
  }),
  device_write: (a) => guarded(async () => {
    if (!str(a.path)) return 'device_write: `path` is required.'
    if (typeof a.content !== 'string') return 'device_write: `content` must be the complete text of the file. Nothing was written.'
    if (!(await askToChange(`Write the file ${a.path}`, a.content.slice(0, 1200)))) return DENIED
    const r = await helperCall<{ path: string; bytes: number; created: boolean }>('/v1/write', { path: a.path, content: a.content })
    return `${r.created ? 'Created' : 'Replaced'} ${r.path} (${r.bytes} bytes).`
  }),
  device_mkdir: (a) => guarded(async () => {
    if (!str(a.path)) return 'device_mkdir: `path` is required.'
    if (!(await askToChange(`Create the folder ${a.path}`, ''))) return DENIED
    const r = await helperCall<{ path: string }>('/v1/mkdir', { path: a.path })
    return `Folder ready: ${r.path}`
  }),
  device_run: (a) => guarded(async () => {
    if (!str(a.command)) return 'device_run: `command` is required.'
    if (!(await askToChange('Run a command on this computer', `${str(a.cwd) ? `in ${a.cwd}\n` : ''}${a.command}`))) return DENIED
    const r = await helperCall<RunRes>('/v1/run', { command: a.command, cwd: a.cwd, timeout: a.timeout })
    const head = r.timedOut ? 'Timed out; stopped.' : `Exit code ${r.exitCode}.`
    return [head, r.stdout && `stdout:\n${r.stdout}`, r.stderr && `stderr:\n${r.stderr}`].filter(Boolean).join('\n')
  }),
  device_apk_build: (a) => guarded(async () => {
    const project = str(a.project)
    if (!project) return 'device_apk_build: `project` is required.'
    const variant = str(a.variant).toLowerCase() === 'release' ? 'Release' : 'Debug'
    const info = await helperCall<{ os: string }>('/v1/info')
    const win = /windows/i.test(info.os)
    if (!(await askToChange(`Build the Android app in ${project} (${variant.toLowerCase()})`, 'This runs Gradle in that folder and can take several minutes.'))) return DENIED
    const command = win
      ? `if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\\Sdk' }; .\\gradlew.bat assemble${variant} --console=plain 2>&1 | Select-Object -Last 40`
      : `export ANDROID_HOME="\${ANDROID_HOME:-$HOME/Android/Sdk}"; chmod +x ./gradlew; ./gradlew assemble${variant} --console=plain 2>&1 | tail -40`
    const r = await helperCall<RunRes>('/v1/run', { command, cwd: project, timeout: 900 })
    const log = [r.stdout, r.stderr].filter(Boolean).join('\n')
    if (r.timedOut) return `The build ran out of time (15 minutes) and was stopped.\n${log}`
    const found = await helperCall<ListRes>('/v1/list', { path: project, recursive: true, pattern: '*.apk' }).catch(() => ({ entries: [] as ListRes['entries'] }))
    const apks = found.entries.filter((e) => /build[\\/]outputs[\\/]apk/.test(e.path)).map((e) => `${e.path} (${e.size} bytes)`)
    return apks.length ? `Build finished. APK:\n${apks.join('\n')}\n\n${log}` : `No APK was produced. Build output:\n${log}`
  }),
}

export const DEVICE_EXECUTORS: Record<string, (args: ToolArgs) => Promise<string>> = Object.fromEntries(
  Object.entries(RAW_EXECUTORS).map(([name, run]) => [name, async (a: ToolArgs) => run({ ...a, path: await fixPath(a.path), cwd: await fixPath(a.cwd) })]),
)

/** Only on the website, only once a helper is set up. Safe to call again after the setting changes. */
export function registerDeviceTools(registry: ToolRegistry): void {
  if (isTauri() || !helperConfigured()) return
  for (const def of DEVICE_TOOL_DEFS) registry.registerBuiltin(def, DEVICE_EXECUTORS[def.name])
  // The app's everyday file and shell tools are what models reach for first, and on the
  // website they have no machine behind them. Keep their names and shapes, point them at
  // the helper, so "read /etc/hostname" lands on this computer.
  for (const [name, device] of Object.entries(BUILTIN_TO_DEVICE)) {
    const def = registry.getToolByName(name)
    if (def) registry.registerBuiltin(def, (args) => {
      // A small model with no "make a folder" tool calls file_write with a folder path and no text: that means a folder.
      if (name === 'file_write' && typeof args.content !== 'string' && typeof args.path === 'string' && !/\.[A-Za-z0-9]{1,8}$/.test(args.path)) return DEVICE_EXECUTORS.device_mkdir(args)
      return DEVICE_EXECUTORS[device](args)
    })
  }
  registry.withdrawBuiltin('file_edit')
}

const BUILTIN_TO_DEVICE: Record<string, string> = {
  file_read: 'device_read',
  file_write: 'device_write',
  file_list: 'device_list',
  file_search: 'device_search',
  shell_execute: 'device_run',
}
