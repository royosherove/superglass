import { isAccountZone } from './accountId'
import { isStickyNote } from './noteDoc'
import type { ArchDocument, ID, NodeItem } from './types'

/**
 * What only one kind of shape has, and what a shape therefore does not keep when it is turned into another
 * kind: the account id of an account zone, and the word by which a sticky note is a small document (`labelAs`).
 * Every door that turns a shape asks here: an operation (api/ops.ts) and the window's "Change shape…".
 */
export interface WentWithKind {
  accountId?: string
  labelAs?: NonNullable<NodeItem['labelAs']>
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

/** The recipe that ends a change of shape made by hand for every phase: each of these shapes loses what only its old kind has. */
export function kindsSettled(ids: readonly ID[]): (draft: ArchDocument) => void {
  return (draft) => {
    for (const id of ids) if (draft.nodes[id]) dropWhatItsKindHad(draft.nodes[id])
  }
}

/** What each of these shapes had before an act and has no more after it, a shape an entry; a shape that lost nothing has none. */
export function wentBetween(was: ArchDocument, now: ArchDocument, ids: readonly ID[]): WentWithKind[] {
  return ids.flatMap((id) => {
    const [before, after] = [was.nodes[id], now.nodes[id]]
    if (before === undefined || after === undefined) return []
    const went: WentWithKind = {
      ...(before.accountId !== undefined && after.accountId === undefined && { accountId: before.accountId }),
      ...(before.labelAs !== undefined && after.labelAs === undefined && { labelAs: before.labelAs }),
    }
    return went.accountId === undefined && went.labelAs === undefined ? [] : [went]
  })
}
