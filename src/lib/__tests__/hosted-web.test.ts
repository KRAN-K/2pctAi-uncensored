import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isHostedWeb } from '../hosted-web'

const here = dirname(fileURLToPath(import.meta.url))

describe('hosted web build skips the setup wizard', () => {
  it('is off under the test/dev server (the desktop wizard is untouched)', () => {
    expect(isHostedWeb()).toBe(false)
  })
  it('Onboarding shows the sign-in gate only on the hosted web, the wizard everywhere else', () => {
    const src = readFileSync(resolve(here, '../../components/onboarding/Onboarding.tsx'), 'utf8')
    expect(src).toMatch(/isHostedWeb\(\) \? <PiSignInGate \/> : <OnboardingWizard \/>/)
  })
})
