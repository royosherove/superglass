import { isAccountZone } from './accountId'
import { isStickyNote, readsAsMarkdown } from './noteDoc'
import { picturesThere } from './noteDocPictures'
import type { ArchDocument, ID, LaterShape, NodeItem, Size3 } from './types'

/**
 * What only one kind of shape has, and what a shape therefore does not keep when it is turned into another
 * kind: the account id of an account zone, and the word by which a sticky note is a small document (`labelAs`).
 * Every door that turns a shape asks here: an operation (api/ops.ts) and the window's "Change shape…".
 *
 * The pictures of such a note go with its word where a PERSON changes its shape (`kindsSettled`), in the step
 * of the change, and are told by their count. An operation that would take them is refused before it asks here.
 */
export interface WentWithKind {
  accountId?: string
  labelAs?: NonNullable<NodeItem['labelAs']>
  /** How many pictures of a sticky note went with its word: those that were there. */
  pictures?: number
}

/** Takes off a shape what only a kind that it is not has. Answers what went, as it was kept; null where nothing did. */
export function dropWhatItsKindHad(node: NodeItem): WentWithKind | null {
  const went: WentWithKind = {}
  if (node.accountId !== undefined && !isAccountZone(node)) {
    went.accountId = node.accountId
    delete node.accountId
  }
  if (node.labelAs !== undefined && !isStickyNote(node)) {
    went.labelAs = node.labelAs
    delete node.labelAs
  }
  return went.accountId === undefined && went.labelAs === undefined ? null : went
}

/** What only its old kind has goes from a shape, and with the word of a sticky note the list of its pictures, which no other shape keeps. */
export function kindSettled(node: NodeItem): void {
  dropWhatItsKindHad(node)
  if (!readsAsMarkdown(node)) delete node.pictures
}

/** The recipe that ends a change of shape made by hand for every phase: each of these shapes is settled in its new kind (`kindSettled`). */
export function kindsSettled(ids: readonly ID[]): (draft: ArchDocument) => void {
  return (draft) => {
    for (const id of ids) {
      const node = draft.nodes[id]
      if (node) kindSettled(node)
    }
  }
}

/** What each of these shapes had before an act and has no more after it, a shape an entry; a shape that lost nothing has none. */
export function wentBetween(was: ArchDocument, now: ArchDocument, ids: readonly ID[]): WentWithKind[] {
  return ids.flatMap((id) => {
    const [before, after] = [was.nodes[id], now.nodes[id]]
    if (before === undefined || after === undefined) return []
    const pictures = after.pictures === undefined ? picturesThere(before.pictures) : 0
    const went: WentWithKind = {
      ...(before.accountId !== undefined && after.accountId === undefined && { accountId: before.accountId }),
      ...(before.labelAs !== undefined && after.labelAs === undefined && { labelAs: before.labelAs }),
      ...(pictures > 0 && { pictures }),
    }
    return went.accountId === undefined && went.labelAs === undefined && went.pictures === undefined ? [] : [went]
  })
}

/** A shape of the file, and as a phase draws it. */
export interface DrawnBy {
  own: NodeItem
  drawn: NodeItem
}

/** What a phase gave a shape and gives it no more: the name, and whether it was a size. */
export interface PhaseGaveNoMore {
  name?: string
  size?: true
}

const entryOf = ({ later }: NodeItem, phase: ID): LaterShape | undefined => (Array.isArray(later) ? later.find((entry: LaterShape | null) => entry?.from === phase) : undefined)

/**
 * What a change of kind that counts from this phase on took of what the phase itself said of the shape: its name
 * and its size there, where the phase said them before and says them no more, and so draws another. What was
 * `sent` beside the kind is what was asked for and is not named. Null where nothing went.
 */
export function phaseGaveNoMore(phase: ID, was: DrawnBy, now: DrawnBy, sent: { label?: string; size?: Partial<Size3> } = {}): PhaseGaveNoMore | null {
  const [before, after] = [entryOf(was.own, phase), entryOf(now.own, phase)]
  const measures = Object.keys(before?.size ?? {}) as Array<keyof Size3>
  const name = before?.label !== undefined && after?.label === undefined && sent.label === undefined && was.drawn.label !== now.drawn.label
  const size = measures.some((measure) => after?.size?.[measure] === undefined && sent.size?.[measure] === undefined && was.drawn.size[measure] !== now.drawn.size[measure])
  return name || size ? { ...(name && { name: was.drawn.label }), ...(size && { size: true }) } : null
}
