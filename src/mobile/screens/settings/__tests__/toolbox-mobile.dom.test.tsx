// @vitest-environment jsdom
/**
 * The phone's Toolbox page: the same store as the desktop sidebar's Toolbox
 * (stores/toolboxStore.ts), so a tool set up on one surface shows here too.
 *
 * Run: npx vitest run src/mobile/screens/settings/__tests__/toolbox-mobile.dom.test.tsx
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const opened: string[] = []
// Opening a tool goes through askAndOpenLink (ui/Markdown.tsx) now, which
// imports openExternal straight from its own module, not the platform barrel.
vi.mock('../../../platform/open-external', async (orig) => ({
  ...(await orig<typeof import('../../../platform/open-external')>()),
  openExternal: vi.fn(async (url: string) => { opened.push(url); return { opened: true } }),
}))
// Opening a tool now asks first (the one door for links, gates.test.ts),
// which otherwise waits on a Dialog host this test does not render.
vi.mock('../../../nav/api', async (orig) => ({
  ...(await orig<typeof import('../../../nav/api')>()),
  navApi: { ...(await orig<typeof import('../../../nav/api')>()).navApi, confirm: async () => true },
}))

const { useToolboxStore } = await import('../../../../stores/toolboxStore')
const { openExternal } = await import('../../../platform/open-external')
const ToolboxPage = (await import('../ToolboxPage')).default

beforeEach(() => {
  useToolboxStore.setState({ urls: {}, custom: [] })
  opened.length = 0
})
afterEach(() => cleanup())

describe('the phone Toolbox page', () => {
  it('says to set an address, then opens it once saved', async () => {
    render(createElement(ToolboxPage))
    expect(screen.getByText('Set address')).toBeTruthy()

    fireEvent.click(screen.getByTestId('m-toolbox-edit-apktool-studio'))
    fireEvent.change(screen.getByTestId('m-toolbox-edit-field'), { target: { value: 'https://my-pi:8443/studio' } })
    fireEvent.click(screen.getByTestId('m-toolbox-edit-save'))
    expect(useToolboxStore.getState().urls['apktool-studio']).toBe('https://my-pi:8443/studio')

    fireEvent.click(screen.getByText('Apktool Studio'))
    await Promise.resolve()
    await Promise.resolve()
    expect(openExternal).toHaveBeenCalledWith('https://my-pi:8443/studio')
  })

  it('refuses a bad address', () => {
    render(createElement(ToolboxPage))
    fireEvent.click(screen.getByTestId('m-toolbox-edit-apktool-studio'))
    fireEvent.change(screen.getByTestId('m-toolbox-edit-field'), { target: { value: 'not a url' } })
    fireEvent.click(screen.getByTestId('m-toolbox-edit-save'))
    expect(screen.getByText(/not a web address/)).toBeTruthy()
    expect(useToolboxStore.getState().urls['apktool-studio']).toBeUndefined()
  })

  it('adds, opens and removes a custom tool', async () => {
    render(createElement(ToolboxPage))
    fireEvent.click(screen.getByTestId('m-toolbox-add'))
    fireEvent.change(screen.getByTestId('m-toolbox-add-name'), { target: { value: 'My Server' } })
    fireEvent.change(screen.getByTestId('m-toolbox-add-address'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByTestId('m-toolbox-add-save'))

    const [tool] = useToolboxStore.getState().custom
    expect(tool).toMatchObject({ name: 'My Server', url: 'https://example.com/' })
    fireEvent.click(screen.getByText('My Server'))
    await Promise.resolve()
    await Promise.resolve()
    expect(openExternal).toHaveBeenCalledWith('https://example.com/')

    fireEvent.click(screen.getByTestId(`m-toolbox-remove-${tool.id}`))
    await Promise.resolve()
    await Promise.resolve()
    expect(useToolboxStore.getState().custom).toHaveLength(0)
  })
})
