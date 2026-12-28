import { fileTooLong, notWritten, readerRefuses } from '../../api/tooLongSaid'
import { headersSaying } from '../../api/wire.mjs'
import { flattenToRoot } from '../../model/diagrams'
import { serializeDocument, writtenTooLong } from '../../model/validate'
import { NAME } from '../../name.mjs'
import { isExample } from '../../persistence/builtInExample'
import { askedNow, openWorkspaceDiagram } from '../../remote'
import { asKept, useDoc } from '../../store/docStore'
import { forgetFolder } from './folderMemory'

/**
 * "Save to the workspace and continue": the agent works on workspace diagrams (docs/ARCHITECTURE.md §4.16), so
 * a diagram that lives only in this browser is first given a file there, and this tab is attached to it the
 * way `?doc=<id>` attaches one: the camera, the selection and the open chat panel stay as they are.
 */

/** Thrown where the workspace has the new diagram and this page could not open it from there: its message says both. */
export class SavedNotOpened extends Error {}

async function refusal(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    const said = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined
    if (typeof said === 'string' && said) return said
  } catch {
    // Not JSON: the status will have to do.
  }
  return `The server answered ${response.status}.`
}

/** Whether what `saveToWorkspace` would save is a built-in example that nobody changed: the whole document, whichever of its diagrams is open. */
export function exampleOnStage(): boolean {
  return isExample(flattenToRoot(useDoc.getState().doc))
}

/**
 * Creates a workspace diagram from the document on the stage and attaches this tab to it, unless the person has
 * gone on to another drawing by the time the workspace has answered: the stage is theirs then, and the diagram
 * is saved all the same. Resolves with the new diagram's id. Throws an `Error` whose message says what went wrong:
 * of a drawing that its file would not give back, what Save to a file says, before anything is sent.
 */
export async function saveToWorkspace(): Promise<string> {
  // The link is asked for now, on this drawing: the server takes its time over the save too, and the person may go on.
  const asked = askedNow()
  // The whole document, inner diagrams included, whichever of them is open right now.
  const doc = flattenToRoot(asKept(useDoc.getState().doc))
  // Asked here as Save to a file asks it, so that a drawing the workspace would refuse does not leave the page.
  const tooLong = writtenTooLong(doc)
  if (tooLong) throw new Error(fileTooLong(tooLong, 'saved'))
  const text = serializeDocument(doc, { compact: true })
  const refused = readerRefuses(text)
  if (refused) throw new Error(notWritten(refused, 'saved'))
  let response: Response
  try {
    response = await fetch('/api/diagrams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headersSaying({ client: 'browser' }) },
      body: text,
    })
  } catch {
    throw new Error(`The local ${NAME.display} server is not answering, so the diagram was not saved.`)
  }
  if (!response.ok) throw new Error(await refusal(response))
  const created = (await response.json()) as { id?: unknown; warnings?: unknown }
  if (typeof created.id !== 'string' || !created.id) throw new Error('The server did not say where it saved the diagram.')
  const id = created.id
  // The id is this diagram's from now on. What the browser kept under it was an earlier diagram's of that id
  // (deleted since, or another workspace's): its folder for the agent is not this one's, nor its "Put away".
  // Forgotten here, where the id is given, for every button that saves, and before the diagram is opened: one
  // that cannot be opened is opened by the person from the address below, under the same id.
  forgetFolder(id)

  // The reader's sentences of what it left out of the drawing or put right in it: where there is one, the file holds another drawing than the one that was sent.
  const repaired = Array.isArray(created.warnings) ? created.warnings.filter((said): said is string => typeof said === 'string') : []
  const linked = await openWorkspaceDiagram(id, undefined, { ...asked, repaired })
  if (linked === false) {
    throw new SavedNotOpened(`The diagram was saved as "${id}" in the workspace, but could not be opened from there. Open it from the address the server gave you: ?doc=${id}`)
  }
  // The person went on to another drawing while the workspace answered: the diagram is saved, and the stage and the address are theirs.
  if (linked === null) return id
  // The address named the example this diagram started from; from here on it names the workspace diagram only.
  const url = new URL(window.location.href)
  if (url.searchParams.has('sample')) {
    url.searchParams.delete('sample')
    window.history.replaceState(window.history.state, '', url)
  }
  return id
}
