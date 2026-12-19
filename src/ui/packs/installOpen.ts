import { create } from 'zustand'

/**
 * Whether the dialog "Install packs from GitHub" stands. Small: the tab "Packs" of Settings reads it, and
 * the dialog itself, with all that asks the server, is loaded when it is opened.
 */
export const useInstallOpen = create<{ open: boolean }>(() => ({ open: false }))

export const openInstall = (): void => useInstallOpen.setState({ open: true })
