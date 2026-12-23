import { create } from 'zustand'
import { useUI } from '../../store/uiStore'

/**
 * Whether the dialog "Install packs from GitHub" stands, and the address that its field begins with: none, or
 * the address that a pack came from. Small: the tab "Packs" of Settings reads it, and the dialog itself, with
 * all that asks the server, is loaded when it is opened. The address is held only while the dialog stands, and
 * the dialog only while Settings does.
 * `wrote` counts the installs through the dialog that wrote a pack: at each the tab asks for its list again.
 */
export const useInstallOpen = create<{ open: boolean; address: string; wrote: number }>(() => ({ open: false, address: '', wrote: 0 }))

/** Opens it with an empty field. It takes no argument: a button hands it its press, and a press is no address. */
export const openInstall = (): void => useInstallOpen.setState({ open: true, address: '' })

/** Opens it with an address in its field. Nothing is asked of the server before a person looks. */
export const openInstallWith = (address: string): void => useInstallOpen.setState({ open: true, address })

/** An install through the dialog wrote a pack. */
export const installWrote = (): void => useInstallOpen.setState(({ wrote }) => ({ wrote: wrote + 1 }))

/** The dialog is gone, and its address with it. */
export const closeInstall = (): void => useInstallOpen.setState({ open: false, address: '' })

/** What ends with the dialog when Settings closes under it: until the chunk of the dialog has come and handed in more, the dialog and its address alone. */
let leaves = closeInstall

/** The chunk of the dialog hands in what leaves it: that ends a look under way too. */
export const leavesWith = (leave: () => void): void => {
  leaves = leave
}

// Settings closed under the dialog by another hand than a person's: the dialog is left with it, also where its chunk has not come yet.
useUI.subscribe((ui) => {
  if (ui.dialog !== 'settings' && useInstallOpen.getState().open) leaves()
})
