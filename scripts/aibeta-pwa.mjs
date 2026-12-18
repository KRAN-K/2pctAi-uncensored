// Makes the website build installable on a phone's home screen.
// Usage: node scripts/aibeta-pwa.mjs out/AiBeta /AiBeta/
// Writes manifest.webmanifest next to index.html and adds the manifest and the
// iPhone tags to index.html. Only the website build is touched; the desktop and
// phone apps keep their own index.html.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function manifestFor(base) {
  return {
    name: '2%Ai',
    short_name: '2%Ai',
    description: 'Your private AI, running on your own Pi.',
    start_url: base,
    scope: base,
    display: 'standalone',
    background_color: '#161616',
    theme_color: '#161616',
    icons: [
      { src: `${base}android-chrome-192x192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}android-chrome-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${base}icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

export function patchIndex(html, base) {
  const tags = [
    `<link rel="manifest" href="${base}manifest.webmanifest" />`,
    '<meta name="theme-color" content="#161616" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-title" content="2%Ai" />',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  ].join('\n    ')
  if (html.includes('rel="manifest"')) return html
  return html.replace('</head>', `    ${tags}\n  </head>`)
}

const [, , dir, base = '/AiBeta/'] = process.argv
if (dir && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(join(dir, 'manifest.webmanifest'), JSON.stringify(manifestFor(base), null, 2))
  const p = join(dir, 'index.html')
  writeFileSync(p, patchIndex(readFileSync(p, 'utf8'), base))
  console.log(`installable: ${dir} (base ${base})`)
}
