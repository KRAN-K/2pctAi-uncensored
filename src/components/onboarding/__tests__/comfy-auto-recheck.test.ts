import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(resolve(here, '../ComfyStep.tsx'), 'utf8')

describe('ComfyStep re-checks for ComfyUI by itself', () => {
  it('polls find_comfyui on a timer while not found and nothing installs', () => {
    expect(src).toMatch(/setInterval\(\(\) => \{\s*backendCall<[^>]*>\('find_comfyui'\)/)
    expect(src).toMatch(/!notFoundYet \|\| busyInstalling/)
  })
  it('stops the timer on cleanup and never runs on macOS', () => {
    expect(src).toMatch(/clearInterval\(timer\)/)
    expect(src).toMatch(/step !== 'comfyui' \|\| isMacOS\(\)/)
  })
})
