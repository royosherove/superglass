import { useEffect, useState } from 'react'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { agent, useAgent } from './agent'

/**
 * A drawing that lives only in this browser is saved to the workspace when its chat is opened (so that an
 * agent can be asked with nothing to save first): once, by the save the state's button makes, with
 * no card and no button in the way. The keyboard goes where the door that opened the chat takes it (the chat's
 * key and a press on the tab look for the message box: `focusAgentChat` of ./actions); it is not taken from
 * someone who is drawing.
 *
 * `inFront`: the Agent tab shows. `browserOnly`: it shows, its server is ready, and the drawing on the stage is
 * in no workspace and is no tutorial's practice drawing. Kept out, where the state stands with its button as it did:
 * - a drawing that took the stage while the tab was already in front (File, New diagram; and the drawing the
 *   chat was opened on, when it comes back after another: File, Reopen previous diagram): the save is made at a
 *   door and nowhere else (the chat's key, "Agent" in the top bar, the tab), so that a new drawing nobody may
 *   ever speak of does not become a file, and one that comes back is not saved a second time unasked. The first
 *   letter typed on the state's button saves it.
 * - a server that does not say it answers this computer alone (one started with --host, or an older one): a look
 *   must not write on a server that others share. Such a server leaves `folders` out of its list of agents
 *   (the store's `takesFolders`).
 * - a drawing whose save failed: the state says why, and its button tries again; the tab left and brought
 *   forward again is a door, and saves.
 * - a drawing that had a place in the workspace while this tab showed it and lost it (its file was deleted
 *   there): saved again unasked, it would bring back what somebody took away.
 *
 * Answers whether the drawing is saved by itself: the tab then shows that it waits, in the state's place.
 */
export function useSavedOnOpening(inFront: boolean, browserOnly: boolean): boolean {
  const thisComputerAlone = useAgent((s) => s.takesFolders)
  const failed = useAgent((s) => s.saveError !== null)
  const drawing = useDoc((s) => s.doc.id)
  const inWorkspace = useRemote((s) => s.documentId !== null)
  /** The drawing this tab last showed from the workspace, by its document's id: kept from the render that saw it there. */
  const [lastInWorkspace, setLastInWorkspace] = useState<string | null>(null)
  if (inWorkspace && lastInWorkspace !== drawing) setLastInWorkspace(drawing)
  /**
   * The drawing that was on the stage as the tab came to the front, the one whose chat was opened. False once
   * another drawing has taken the stage under the open tab: that door is used up, for the first drawing too when
   * it comes back (File, Reopen previous diagram). Null while the tab does not show.
   */
  const [openedOn, setOpenedOn] = useState<string | false | null>(null)
  if (!inFront) {
    if (openedOn !== null) setOpenedOn(null)
  } else if (openedOn === null) setOpenedOn(drawing)
  else if (openedOn !== false && openedOn !== drawing) setOpenedOn(false)
  const byItself = browserOnly && thisComputerAlone && !failed && openedOn === drawing && lastInWorkspace !== drawing
  useEffect(() => {
    if (byItself) void agent.save()
  }, [byItself])
  // Why a save failed is said for as long as the tab that asked for it stays in front. Once the tab has left the
  // front the reason is forgotten: the way back is a door like any other, and tries anew.
  useEffect(() => (inFront ? () => agent.forgetFailedSave() : undefined), [inFront])
  return byItself
}
