import { create } from 'zustand'
import type { ID } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'

/**
 * The facts of a person's own that are half typed in "About it" (AboutSection.tsx), by the drawing and the shapes
 * they were typed for. They are the page's and not one mount's: the right bar and the dialog of a shape's options
 * show the same row, and a mount that goes (another selection, a dialog that closes) drops no typed word. Not the
 * document's and in no file: gone after a reload.
 */

/** A fact as far as it is typed: whether its row is open, and what its two boxes hold. */
export interface NewFact {
  adding: boolean
  name: string
  value: string
}

/** Nothing typed and the row closed: where every shape starts, and what "Add" leaves. */
export const NO_NEW_FACT: NewFact = { adding: false, name: '', value: '' }

const useNewFacts = create<Record<string, NewFact>>(() => ({}))
/** The same shapes are the same key in whatever order they were selected (the selection keeps that order). */
const keyOf = (ids: readonly ID[]): string => `${useDoc.getState().doc.id} ${[...ids].sort().join(' ')}`

/** The fact half typed for these shapes, and the way to change it. */
export function useNewFact(ids: readonly ID[]): [NewFact, (next: Partial<NewFact>) => void] {
  const key = keyOf(ids)
  const fact = useNewFacts((all) => all[key] ?? NO_NEW_FACT)
  return [fact, (next) => useNewFacts.setState((all) => ({ [key]: { ...(all[key] ?? NO_NEW_FACT), ...next } }))]
}

/** Whether a fact was typed for these shapes and not added: a view asks before it closes over it. */
export function factUnkept(ids: readonly ID[]): boolean {
  const { name, value } = useNewFacts.getState()[keyOf(ids)] ?? NO_NEW_FACT
  return name.trim() !== '' || value.trim() !== ''
}

/** Forgets every fact half typed, as when the page loads: for tests. */
export function forgetNewFacts(): void {
  useNewFacts.setState({}, true)
}
