import { headersSaying } from '../../api/wire.mjs'
import { currentDoc } from '../../commands/context'
import { subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { clientId } from '../../remote/sync'
import { useRemote } from '../../remote/status'
import type { CopyInHand } from './copyInHand'
import { COPY_GONE, FOLLOW_REFUSED, FOLLOW_UNSAVED } from './updateCopySaid'

/**
 * Has a copy follow its original by itself, or ends that. The server carries it out by the operation
 * updateFromOriginal, because the workspace keeps which copies somebody asked it to have follow; the drawing alone
 * does not make one follow. The tab takes the change by its stream, as one step of Undo.
 */

/** How long a save that is under way is waited for. */
const SAVED_WITHIN_MS = 5_000
/** How long the server has for its answer. */
const ANSWER_WITHIN_MS = 30_000

const addressOf = (id: string, rest: string): string => `/api/diagrams/${encodeURIComponent(id)}${rest}`

/** Whether the drawing says that this copy follows its original. */
export const saysFollow = (doc: ArchDocument, copy: CopyInHand): boolean => subDiagramsOf(doc)[copy.id]?.copyLive === true

/** Whether nobody asked in this workspace for the following that the drawing speaks of, by the server's check. False where it does not answer. */
export async function notAskedHere(copy: CopyInHand): Promise<boolean> {
  const { documentId } = useRemote.getState()
  if (documentId === null) return false
  try {
    const response = await fetch(addressOf(documentId, '/check'), { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })
    const { notes } = (await response.json()) as { notes?: Array<{ kind?: unknown; diagram?: unknown }> }
    return Array.isArray(notes) && notes.some(({ kind, diagram }) => kind === 'copy-not-following' && diagram === copy.id)
  } catch {
    return false
  }
}

/** Waits until the workspace holds what is on the stage. False where it does not come to that in time. */
function saved(): Promise<boolean> {
  const holds = (): boolean => useRemote.getState().state === 'saved'
  if (holds()) return Promise.resolve(true)
  return new Promise((resolve) => {
    const end = (yes: boolean): void => {
      clearTimeout(timer)
      stop()
      resolve(yes)
    }
    const timer = setTimeout(() => end(false), SAVED_WITHIN_MS)
    const stop = useRemote.subscribe(() => holds() && end(true))
  })
}

export type FollowAnswer = 'done' | 'ring' | { says: string }

/** Turns following on, which brings the copy up to date too, or off, which does nothing else. */
export async function followCopyHere(copy: CopyInHand, live: boolean, overwrite: boolean, asShown: () => boolean = () => true): Promise<FollowAnswer | false> {
  const there = await saved()
  if (!asShown()) return false
  const { documentId } = useRemote.getState()
  if (!there || documentId === null) return { says: FOLLOW_UNSAVED }
  if (subDiagramsOf(currentDoc())[copy.id]?.copyOf !== copy.of) return { says: COPY_GONE }
  try {
    const response = await fetch(addressOf(documentId, '/ops'), {
      method: 'POST',
      // A name of this tab's own, so that the tab takes the change in without naming somebody else for it.
      headers: { 'Content-Type': 'application/json', ...headersSaying({ client: `${clientId}.copy` }) },
      body: JSON.stringify({ ops: [{ op: 'updateFromOriginal', diagram: copy.id, live, ...(live && overwrite && { overwrite }) }] }),
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    })
    if (!response.ok) return { says: FOLLOW_REFUSED }
    const { results } = (await response.json()) as { results?: Array<{ follows?: Array<{ diagram: string; live: boolean }> }> }
    return results?.[0]?.follows?.some((one) => one.diagram === copy.id && one.live === live) ? 'done' : 'ring'
  } catch {
    return { says: FOLLOW_REFUSED }
  }
}
