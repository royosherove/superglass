import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { knownById } from '../../extend/known'
import type { Listed } from '../../extend/listing'
import { previewOf } from '../../extend/taking'
import { useUI } from '../../store/uiStore'

/**
 * "Look first" as the page keeps it: which kinds give a look, what ends each look that is on, and which looks
 * carry the two answers themselves.
 *
 * A look shows ONE state of an offer without adding it. So it is ended (`endLook`) when the person answers "Not
 * now" on the card, when the offer was taken out, and when the offer changed (`lookChanged`): a look the person
 * is in then begins again with the new state, and any other is over. An offer that is added while it is looked
 * at is its taker's to take over: its look is over (`lookEnded`) and nothing is ended.
 *
 * A kind may end a look by itself (the person went elsewhere). One that says so (`lookEnded`) is forgotten here
 * at once; of one that does not, what ends the look is kept until the next news of its offer, and asking it
 * then does nothing (`Preview` in src/extend/taking.ts).
 */
const ends = new Map<string, () => void>()

/**
 * The offers whose look says "Not added yet" with "Not now" and "Add to my app" of its own (a view's band): the
 * card steps back for them until the look ends, so that the two answers stand on the stage once.
 */
export const useLooks = create<{ answering: readonly string[] }>(() => ({ answering: [] }))

/**
 * Which kinds of these rows give a look ("Look first"), asked once a row of the kind is there to show: the one
 * place the card and File, Extensions ask it.
 */
export function useKindsWithLook(rows: readonly Pick<Listed, 'kind'>[]): ReadonlySet<string> {
  const [found, setFound] = useState<ReadonlySet<string>>(new Set())
  const wanted = [...new Set(rows.map((row) => row.kind).filter((kind): kind is string => kind !== null))].sort().join(' ')
  useEffect(() => {
    let stale = false
    const kinds = wanted === '' ? [] : wanted.split(' ')
    void Promise.all(kinds.map(async (kind) => ((await previewOf(kind)) ? kind : null))).then((answers) => {
      if (!stale) setFound(new Set(answers.filter((kind): kind is string => kind !== null)))
    })
    return () => {
      stale = true
    }
  }, [wanted])
  return found
}

/** A kind's look that carries the two answers itself says when it begins. */
export function lookBegan(id: string): void {
  const { answering } = useLooks.getState()
  if (!answering.includes(id)) useLooks.setState({ answering: [...answering, id] })
}

/**
 * A look is over, however it ended: the kind says so of one it ended by itself (the person went elsewhere, or
 * answered on the look), and the page of an offer that was added (what shows of it now is its taker's).
 */
export function lookEnded(id: string): void {
  ends.delete(id)
  const { answering } = useLooks.getState()
  if (answering.includes(id)) useLooks.setState({ answering: answering.filter((one) => one !== id) })
}

/** "Look first" on the card and in File, Extensions: shows the offer as it is now, and says so where that fails. */
export async function lookFirst(id: string): Promise<void> {
  const extension = knownById(id)?.extension
  if (!extension) return
  try {
    const preview = await previewOf(extension.kind)
    if (!preview) return
    const end = await preview(extension)
    // The offer may have changed or gone while its look was on its way: what would show is no longer offered.
    if (knownById(id)?.extension === extension) ends.set(id, end)
    else end()
  } catch {
    useUI.getState().toast(`${extension.name} could not be shown.`, 'error')
  }
}

/** Ends the look of this offer, where one is on. */
export function endLook(id: string): void {
  const end = ends.get(id)
  lookEnded(id)
  end?.()
}

/**
 * The offer changed. A look the person is IN, as its kind says (`lookBegan`), ends and begins again with the new
 * state before a frame is drawn: who looks at an offer and asks for a change sees it where they look. Any other
 * look ends with the state it showed: the person may have left it, and nothing brings a person into a view by an
 * agent's doing.
 */
export function lookChanged(id: string): void {
  const personIsIn = useLooks.getState().answering.includes(id)
  endLook(id)
  if (personIsIn) void lookFirst(id)
}
