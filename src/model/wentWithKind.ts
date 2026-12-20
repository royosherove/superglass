import { isAccountZone } from './accountId'
import { isStickyNote, readsAsMarkdown } from './noteDoc'
import { picturesThere } from './noteDocPictures'
import type { ArchDocument, ID, NodeItem } from './types'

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

/**
 * The recipe that ends a change of shape made by hand for every phase: each of these shapes loses what only its
 * old kind has, and with the word of a sticky note the list of its pictures, which no other shape keeps.
 */
export function kindsSettled(ids: readonly ID[]): (draft: ArchDocument) => void {
  return (draft) => {
    for (const id of ids) {
      const node = draft.nodes[id]
      if (!node) continue
      dropWhatItsKindHad(node)
      if (!readsAsMarkdown(node)) delete node.pictures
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
