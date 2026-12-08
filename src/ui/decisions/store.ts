import { create } from 'zustand'
import { aboutOpen } from '../../model/decisions'
import type { DecisionAbout } from '../../model/decisions'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What the dialog of decisions was opened for: a record to show, or a new one about these items. Read once by
 * the dialog when it opens; the drawing itself is never kept here.
 */
export interface Asked {
  /** The record to open at; 'new' for a new one. Absent: the list, at its first record. */
  record?: ID | 'new'
  /** What a new record is about. */
  about?: DecisionAbout[]
}

export const useDecisionsAsked = create<{ asked: Asked }>()(() => ({ asked: {} }))

/** Opens the dialog of decisions for this. */
export function openDecisions(asked: Asked = {}): void {
  useDecisionsAsked.setState({ asked })
  useUI.getState().openDialog('decisions')
}

/** The selected shapes and connectors of the open diagram, as a record names them. */
export function selectedAbout(): DecisionAbout[] {
  const { doc } = useDoc.getState()
  const { nodeIds, edgeIds } = useUI.getState().selection
  return [...nodeIds.map((node) => aboutOpen(doc, { node })), ...edgeIds.map((edge) => aboutOpen(doc, { edge }))].filter((entry) => entry !== undefined)
}

/** Opens the dialog at a new record about whatever is selected; with nothing selected, about the whole drawing. */
export const addDecisionAboutSelection = (): void => openDecisions({ record: 'new', about: selectedAbout() })
