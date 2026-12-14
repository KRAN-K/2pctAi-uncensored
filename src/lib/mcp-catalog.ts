// Plugin catalog (2%Ai fork): ready-made MCP server entries the user picks in
// Settings -> MCP -> Add server -> "Start from a plugin". Picking one only
// fills the form; nothing runs until the user saves and connects it, and every
// tool of every server still asks first (permission category 'mcp').
//
// Secrets: a token is typed into the form and kept in the vault
// (lib/mcp-secrets.ts), never written here.

export interface CatalogPlugin {
  id: string
  name: string
  /** What it gives the model, one line. */
  blurb: string
  transport: 'stdio' | 'http'
  /** http only */
  url?: string
  /** stdio only */
  command?: string
  args?: string
  /** Tells the user what to add or do before it works. */
  note?: string
  /** What it needs on this computer (shown as a small tag). */
  needs?: 'node' | 'uv' | 'token' | 'google-login'
}

export const PLUGIN_CATALOG: CatalogPlugin[] = [
  {
    id: 'github', name: 'GitHub', transport: 'http', needs: 'token',
    blurb: 'Repos, files, issues, pull requests, code search.',
    url: 'https://api.githubcopilot.com/mcp/',
    note: 'Paste a GitHub fine-grained token in the Token box. To let it make changes, give the token only the repos you choose, with Contents: Read and write, Pull requests: Read and write, Issues: Read and write. Read-only access to a repo means it can look but not change. Every change still asks you first. Ask for repos by name.',
  },
  {
    id: 'apktool-studio', name: 'Apktool Studio', transport: 'http', needs: 'token',
    blurb: 'Lets the chat list your APK projects, search and read files, find usages, edit, checkpoint and rebuild.',
    url: 'https://your-studio-address/mcp',
    note: 'Replace the address with your own Studio address and keep /mcp at the end (for example https://your-pi.example.ts.net:8443/mcp). Paste your Studio token in the Token box. The tool\'s own code lives in your apktool-studio repo on GitHub: ask the chat to change it there, then to run studio_update_tool. Every call still asks first.',
  },
  {
    id: 'gmail', name: 'Gmail', transport: 'stdio', needs: 'google-login',
    blurb: 'Search, read, draft and send mail, and manage labels.',
    command: 'npx', args: '-y @gongrzhe/server-gmail-autoauth-mcp',
    note: 'Third-party server. One-time setup: create a Google Cloud OAuth "Desktop" client, save its JSON as ~/.gmail-mcp/gcp-oauth.keys.json, then run: npx @gongrzhe/server-gmail-autoauth-mcp auth',
  },
  {
    id: 'filesystem', name: 'Files', transport: 'stdio', needs: 'node',
    blurb: 'Read and write files in folders you name.',
    command: 'npx', args: '-y @modelcontextprotocol/server-filesystem ',
    note: 'Add the folder(s) it may use at the end of the arguments, for example D:\\Claude.',
  },
  {
    id: 'git', name: 'Git', transport: 'stdio', needs: 'uv',
    blurb: 'Status, diff, log, commit in a local repository.',
    command: 'uvx', args: 'mcp-server-git --repository ',
    note: 'Add the repository folder at the end of the arguments.',
  },
  {
    id: 'fetch', name: 'Web page reader', transport: 'stdio', needs: 'uv',
    blurb: 'Fetches a web page and turns it into readable text.',
    command: 'uvx', args: 'mcp-server-fetch',
  },
  {
    id: 'search', name: 'Web search (DuckDuckGo)', transport: 'stdio', needs: 'uv',
    blurb: 'Web search without an account or key.',
    command: 'uvx', args: 'duckduckgo-mcp-server',
  },
  {
    id: 'docs', name: 'Library docs (Context7)', transport: 'stdio', needs: 'node',
    blurb: 'Current documentation for code libraries.',
    command: 'npx', args: '-y @upstash/context7-mcp',
  },
  {
    id: 'browser', name: 'Browser (Playwright)', transport: 'stdio', needs: 'node',
    blurb: 'Opens pages, clicks and reads them like a person would.',
    command: 'npx', args: '@playwright/mcp@latest',
    note: 'First start downloads a browser; it can take a few minutes.',
  },
  {
    id: 'memory', name: 'Memory', transport: 'stdio', needs: 'node',
    blurb: 'A small knowledge graph the model can save facts into.',
    command: 'npx', args: '-y @modelcontextprotocol/server-memory',
  },
  {
    id: 'thinking', name: 'Step-by-step thinking', transport: 'stdio', needs: 'node',
    blurb: 'Helps a model break a hard problem into steps.',
    command: 'npx', args: '-y @modelcontextprotocol/server-sequential-thinking',
  },
  {
    id: 'time', name: 'Time and time zones', transport: 'stdio', needs: 'uv',
    blurb: 'Current time and time zone conversion.',
    command: 'uvx', args: 'mcp-server-time',
  },
]

export const NEEDS_LABEL: Record<NonNullable<CatalogPlugin['needs']>, string> = {
  node: 'needs Node.js',
  uv: 'needs uv (Python)',
  token: 'needs a token',
  'google-login': 'needs Google login',
}
