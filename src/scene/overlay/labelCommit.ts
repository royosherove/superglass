import { KINDS } from '../../model/defaults'
import { homeLoopLabel, homeLoopLabelPatch, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import { isNodeEditable } from '../../model/layers'
import { cleanText, feedsAsBlanks } from '../../model/line'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { EditingTarget } from '../../store/uiStore'
import { amountTyped, commitAmount } from './amountField'
import type { AmountCommit } from './amountField'

/** What committing an inline edit did to the document; `refused` is of an amount alone: what was typed is no amount. */
export type CommitResult = AmountCommit | 'removed'

/**
 * A label as stored: cleaned as a file's reader cleans a label (Unix line breaks, no characters that cannot be
 * seen; a vertical tab or a form feed between two words is a blank), no trailing spaces on any line, no blank
 * lines or spaces around it.
 */
export function cleanLabel(text: string): string {
  return cleanText(feedsAsBlanks(text), 'label')
    // Only a run of blanks that begins after something else is looked at: a run is then walked once.
    .replace(/(?<![ \t])[ \t]+$/gm, '')
    .trim()
}

/** The text an inline edit starts from, or null when the item no longer exists. */
export function currentLabel(target: EditingTarget): string | null {
  if (target.type === 'amount') return amountTyped(target.id)
  const { doc } = useDoc.getState()
  if (target.type === 'loop') {
    const loop = homeLoopsOf(doc).find((one) => one.id === target.id)
    return loop ? (homeLoopLabel(loop, target.trip) ?? '') : null
  }
  const item = target.type === 'node' ? doc.nodes[target.id] : doc.edges[target.id]
  return item ? item.label : null
}

/** Writes a label without an undo step. */
function setLabelQuietly(target: EditingTarget, label: string): void {
  if (target.type === 'loop') {
    const loop = patchedHomeLoop(useDoc.getState().doc, target.id, homeLoopLabelPatch(target.trip, label))
    if (loop) useDoc.getState().apply((d) => putHomeLoop(d, loop), { history: false })
    return
  }
  useDoc.getState().apply(
    (d) => {
      const item = target.type === 'node' ? d.nodes[target.id] : d.edges[target.id]
      if (item) item.label = label
    },
    { history: false },
  )
}

/**
 * True when committing this text would take the shape away: a free-text shape is nothing but its text, so
 * emptying one removes it, as Miro and Figma do, rather than leaving an invisible shape behind.
 */
export function wouldRemove(target: EditingTarget, text: string): boolean {
  if (target.type !== 'node' || cleanLabel(text) !== '') return false
  const { doc } = useDoc.getState()
  const node = doc.nodes[target.id]
  return !!node && node.kind === 'text' && isNodeEditable(doc, node)
}

/**
 * The document as it was before the latest step, when that step made this shape and there is nothing to redo:
 * taking the step back takes the shape with it. Null for a shape that was there before, and for none.
 */
function beforeItsMaking(id: ID): ArchDocument | null {
  const { doc, past, future } = useDoc.getState()
  const before = past[past.length - 1]
  if (!doc.nodes[id] || !before || future.length > 0) return null
  if (before.nodes[id] || (before.openDiagramId ?? null) !== (doc.openDiagramId ?? null)) return null
  return before
}

/** True for a shape that was only just made: its making is the latest step in the history, with nothing to redo. */
export function justMade(target: EditingTarget): boolean {
  return target.type === 'node' && beforeItsMaking(target.id) !== null
}

/**
 * The shapes of the latest step whose names were written into that step. The history cannot tell: a name
 * written with no step of its own leaves the making as the latest step, at a second rename too.
 */
let namedInTheirMaking: ReadonlySet<ID> = new Set()

/**
 * True when a name written to this shape now goes into the step that made it (in both interfaces; so that a
 * person can move really fast): that step is the latest and the shape has had no name written
 * into it yet. One Undo then takes the shape, the connector it came joined by and its name, and one Redo brings
 * all three. A second name is a step of its own, also at once and after Undo and Redo. A shape whose given name
 * was kept has had none: the first name typed for it later, with no other step between, still goes with its making.
 * Not a free text: it is nothing but its text, and has its own rule for going as it came (`justCreatedText`).
 */
function goesWithItsMaking(id: ID): boolean {
  if (namedInTheirMaking.has(id)) return false
  return beforeItsMaking(id) !== null && useDoc.getState().doc.nodes[id].kind !== 'text'
}

/** Writes a shape's name into the step that made it, and remembers that it has had one. */
function nameWithItsMaking(target: EditingTarget, label: string): void {
  setLabelQuietly(target, label)
  // Only a shape of the latest step is ever asked about: what an earlier step made is forgotten here.
  namedInTheirMaking = new Set([...namedInTheirMaking, target.id].filter((id) => beforeItsMaking(id) !== null))
}

export interface CommitOptions {
  /**
   * The label the edit began with, when what was typed has been kept in the document along the way
   * (`keepLabel`). The label is put back to this first, so the undo step recorded here is the whole edit.
   */
  from?: string
}

/**
 * Writes an edited label to the document as one undo step, and only when it really changed
 * (opening the editor and leaving it must not litter the undo history). The first name of a shape that was
 * only just made is no step of its own: it goes into the step that made the shape (`goesWithItsMaking`).
 *
 * A free-text shape is nothing but its text, so emptying one removes it (see `wouldRemove`). The text of a trip of
 * a loop that ends empty leaves no property in the loop. An amount is a number and has its own rules (./amountField.ts).
 */
export function commitLabel(target: EditingTarget, text: string, options: CommitOptions = {}): CommitResult {
  if (target.type === 'amount') return commitAmount(target.id, text)
  const label = cleanLabel(text)
  if (options.from !== undefined && currentLabel(target) !== null && currentLabel(target) !== options.from) {
    setLabelQuietly(target, options.from)
  }
  const store = useDoc.getState()

  if (target.type === 'loop') {
    const stored = currentLabel(target)
    if (stored === null) return 'missing'
    if (text === stored || label === stored) return 'unchanged'
    // An emptied text takes the property away: the model keeps no key for a trip that says nothing.
    store.updateHomeLoop(target.id, homeLoopLabelPatch(target.trip, label))
    return 'changed'
  }

  if (target.type === 'edge') {
    const edge = store.doc.edges[target.id]
    if (!edge) return 'missing'
    if (text === edge.label || label === edge.label) return 'unchanged'
    // An emptied text forgets where a person put it along the line, in the same undo step: a text typed later
    // stands where the app puts it. The key goes, so no place is left behind with no value.
    if (label === '' && edge.labelAlong !== undefined) {
      store.apply((draft) => {
        const emptied = draft.edges[edge.id]
        if (!emptied) return
        emptied.label = label
        delete emptied.labelAlong
      })
    } else store.updateEdge(edge.id, { label })
    return 'changed'
  }

  const node = store.doc.nodes[target.id]
  if (!node) return 'missing'
  if (wouldRemove(target, text)) {
    store.removeNodes([node.id])
    return 'removed'
  }
  if (text === node.label || label === node.label) return 'unchanged'
  if (goesWithItsMaking(node.id)) nameWithItsMaking(target, label)
  else store.updateNode(node.id, { label })
  return 'changed'
}

/**
 * Keeps the text typed so far in the document while the edit goes on, so that the autosave has it should the
 * page go away mid-sentence (a reload, a closed tab, a crash). It is not an undo step: the edit still becomes
 * one step when it ends (hand `commitLabel` the label the edit began with). It never removes anything: a text
 * shape that is empty for the moment stays as it was. An amount is not kept: half a number moves every bar.
 *
 * @returns true when the document changed
 */
export function keepLabel(target: EditingTarget, text: string): boolean {
  if (target.type === 'amount') return false
  const label = cleanLabel(text)
  const stored = currentLabel(target)
  if (stored === null || stored === label || stored === text || wouldRemove(target, text)) return false
  setLabelQuietly(target, label)
  return true
}

function count(record: Record<string, unknown>): number {
  let n = 0
  for (const _ in record) n += 1
  return n
}

/**
 * For a free-text shape that has only just been dropped and that nobody has typed in: the document as it was
 * before the shape was made. Null for anything else.
 *
 * "Only just" means its creation is the latest step in the history with nothing to redo (`beforeItsMaking`)
 * and that step did nothing but add this one shape, so taking the step back takes back the shape and nothing else.
 */
export function justCreatedText(target: EditingTarget): ArchDocument | null {
  if (target.type !== 'node') return null
  const before = beforeItsMaking(target.id)
  if (!before) return null
  const { doc } = useDoc.getState()
  const node = doc.nodes[target.id]
  if (node.kind !== 'text') return null
  // Text somebody wrote (a pasted or duplicated text shape is "just created" too) is never thrown away.
  if (cleanLabel(node.label) !== '' && node.label !== KINDS.text.label) return null
  // Parts of a document that a step does not touch are the same objects before and after it.
  if (before.edges !== doc.edges || before.layers !== doc.layers) return null
  if (count(before.nodes) !== count(doc.nodes) - 1) return null
  for (const id in before.nodes) if (before.nodes[id] !== doc.nodes[id]) return null
  return before
}

/**
 * Takes a just-created text shape back together with the step that created it, as if it had never been dropped:
 * nothing to undo, nothing to redo. `before` is what `justCreatedText` returned when the edit began.
 * Does nothing (and returns false) when anything has been done since: then the shape is part of the diagram.
 */
export function takeBackCreation(target: EditingTarget, before: ArchDocument): boolean {
  const store = useDoc.getState()
  if (target.type !== 'node' || !store.doc.nodes[target.id] || store.inGesture()) return false
  if (store.past[store.past.length - 1] !== before || store.future.length > 0) return false
  store.undo()
  if (useDoc.getState().doc.nodes[target.id]) return false
  // The store has no action for forgetting a step. Undo has just put the document with the shape at the head of
  // the redo list; dropping that entry leaves the history exactly as it was before the shape was dropped.
  useDoc.setState((s) => ({ future: s.future.slice(1) }))
  return true
}
