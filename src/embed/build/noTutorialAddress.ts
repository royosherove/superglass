/**
 * Stands in the viewer for the address of a tutorial (src/tutorials/address.ts), which takes the window of
 * the app to another address. The viewer teaches nothing and its frame stays where it is: no tutorial is
 * gone to, none is heard of, and there is no way back to take.
 */
import type { RunsWhere } from '../../tutorials/address'

export type { RunsWhere }

/** No key: the frame keeps nothing. */
export const FROM_KEY = ''

export const tutorialAddress = (): string => ''

export const holdsNothingOfAPersons = (): boolean => false

export const runsWhere = (): RunsWhere => 'here'

export const wayBack = (): string | null => null

export const goBack = (): boolean => false

export function hearNewTab(): void {}

export function sayOpened(): void {}

export const goToTutorial = (): RunsWhere | null => null
