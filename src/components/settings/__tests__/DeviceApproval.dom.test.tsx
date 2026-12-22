// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { askToChange, useDeviceApprovals } from '../../../lib/device-helper'
import { DeviceApprovalDialog } from '../DeviceApproval'

afterEach(() => { cleanup(); useDeviceApprovals.setState({ sessionOn: false, queue: [] }) })

describe('DeviceApprovalDialog', () => {
  it('shows nothing until the chat asks, then shows what it wants and answers', async () => {
    render(<DeviceApprovalDialog />)
    expect(screen.queryByTestId('device-approval')).toBeNull()
    let answer!: Promise<boolean>
    act(() => { answer = askToChange('Run a command on this computer', 'rm -r ~/old') })
    expect(screen.getByTestId('device-approval-detail').textContent).toBe('rm -r ~/old')
    fireEvent.click(screen.getByTestId('device-deny'))
    expect(await answer).toBe(false)
    expect(screen.queryByTestId('device-approval')).toBeNull()
  })

  it('"for this session" says yes and stops asking', async () => {
    render(<DeviceApprovalDialog />)
    let answer!: Promise<boolean>
    act(() => { answer = askToChange('Make a folder', '') })
    fireEvent.click(screen.getByTestId('device-approve-session'))
    expect(await answer).toBe(true)
    expect(useDeviceApprovals.getState().sessionOn).toBe(true)
  })
})
