import { useEffect } from 'react'
import { create } from 'zustand'
import { isLinkedDiagramShape, nameAsDrawn } from '../../model/linkedDiagram'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import type { NodeItem } from '../../model/types'
import { workspaceDiagrams } from '../agent/history/diagrams'

/**
 * The workspace's diagrams as the page last heard of them, each id with its name: what a Diagram shape is named
 * with on the stage and in a picture, and what its field offers. Asked the first time a Diagram shape is drawn,
 * each time the field is opened and each time a link is followed, so a diagram that was renamed or removed
 * meanwhile is said as it is from then on.
 */
export const useWorkspaceNames = create<{ names: WorkspaceNames }>()(() => ({ names: undefined }))

/** Asks the workspace for its diagrams and gives the answer back: null where no workspace answers. The page keeps a list that came; where none comes it keeps the list that it held. */
export async function readWorkspaceNames(): Promise<WorkspaceNames> {
  const names = await workspaceDiagrams()
  useWorkspaceNames.setState((held) => ({ names: names ?? held.names ?? null }))
  return names
}

/** The question of the shapes that were drawn before the first answer, while it is on its way: one for all of them. */
let first: Promise<unknown> | null = null

function askForTheFirstTime(): void {
  first ??= readWorkspaceNames().finally(() => {
    first = null
  })
}

/** A shape's name as the stage draws it (`nameAsDrawn`): a Diagram shape's with what it links to under it, an account zone's with its id. */
export function useLabelWithLink(node: NodeItem): string {
  const links = isLinkedDiagramShape(node)
  const names = useWorkspaceNames((s) => (links ? s.names : undefined))
  useEffect(() => {
    if (links && useWorkspaceNames.getState().names === undefined) askForTheFirstTime()
  }, [links])
  return nameAsDrawn(node, names)
}
