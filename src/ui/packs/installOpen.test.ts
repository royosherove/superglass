import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { closeInstall, leavesWith, openInstallWith, useInstallOpen } from './installOpen'

beforeEach(() => {
  useUI.setState({ dialog: 'settings' })
})

afterEach(() => {
  leavesWith(closeInstall)
  closeInstall()
  useUI.setState({ dialog: null })
})

describe('the dialog that installs, where the chunk that draws it has not come', () => {
  it('is let go with its address when Settings closes: Settings opened again shows no dialog', () => {
    openInstallWith('tidewater-labs/lantern-shapes@next')
    useUI.getState().openDialog(null)
    expect(useInstallOpen.getState()).toMatchObject({ open: false, address: '' })
    useUI.getState().openDialog('settings')
    expect(useInstallOpen.getState()).toMatchObject({ open: false, address: '' })
  })

  it('stands with its address while Settings stands', () => {
    openInstallWith('tidewater-labs/lantern-shapes@next')
    useUI.setState({ dialog: 'settings' })
    expect(useInstallOpen.getState()).toMatchObject({ open: true, address: 'tidewater-labs/lantern-shapes@next' })
  })
})

describe('what the chunk of the dialog hands in to end with it', () => {
  it('is called once when Settings closes under a dialog that stands, and not where none stands', () => {
    const left = vi.fn(closeInstall)
    leavesWith(left)
    useUI.getState().openDialog(null)
    useUI.getState().openDialog('settings')
    expect(left).not.toHaveBeenCalled()
    openInstallWith('tidewater-labs/lantern-shapes@next')
    useUI.getState().openDialog(null)
    expect([left.mock.calls.length, useInstallOpen.getState().open]).toEqual([1, false])
  })
})
