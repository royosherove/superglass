import { expect } from 'vitest'
import { sidePanelOnScreen, toggleSidePanel } from './away'

/* What the tests of the side panel's hiding share: the two parts of the Design tab, and a person's two wishes. */

export const BOTH = { layers: true, inspector: true }

/** A person hides the panel that is on the screen: by the one command's deed, or by `how` (the command, its key, a button). */
export function hideSidePanel(how: () => void = toggleSidePanel): void {
  expect(sidePanelOnScreen(), 'the panel is on the screen before it is hidden').toBe(true)
  how()
}

/** A person asks for the panel that is away, in the same ways. */
export function showSidePanel(how: () => void = toggleSidePanel): void {
  expect(sidePanelOnScreen(), 'the panel is away before it is asked for').toBe(false)
  how()
}
