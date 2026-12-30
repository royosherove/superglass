import { changedInCopy } from '../model/copyNote'
import { isBehind, printsOfOriginal } from '../model/copyBehind'
import type { OriginalPrints } from '../model/copyBehind'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, ID, SubDiagram } from '../model/types'
import { diagramAsked } from './asked'
import type { CheckAsked } from './asked'
import type { CheckNote } from './check'
import { operationWritten } from './checkCures'
import type { CheckAnswer, CuredFinding } from './checkCures'
import { changedInWords } from './copySaid'
import { idToCopy, isPlainId, isRecord, show, showLines, showSome } from './fields'
import { inWords } from './insertDiagram'
import { quotedWhole } from './labelSaid'
import { openersOf } from './levels'
import type { Originals } from './originals'

/**
 * What a check says of the copies inside shapes: which are behind their originals, and the operation that brings
 * them up to date. The drawing alone does not know it, so whoever has the workspace reads the originals and hands
 * them over. Which copies are told anything is the workspace's word (server/copies.ts): a drawing that only says
 * of itself that it holds a copy of a diagram is told nothing of that diagram.
 */

/** The operation that brings copies up to date, as a finding offers it. */
export type CopyOperation = { op: 'updateFromOriginal'; diagram: ID } | { op: 'updateFromOriginal'; from: string }

/** The originals of the copies in a drawing that are told of them. */
export interface CopiesRead extends Pick<Originals, 'itself' | 'read'> {
  /** The originals that are told of: one that is not among `read` is not in the workspace. */
  told: ReadonlySet<string>
  /** The originals that were not read, because those before them hold as much as one answer reads. */
  unread: readonly string[]
}

type Copy = SubDiagram & { copyOf: string }

/** The most copies that one sentence names. */
const COPIES_NAMED = 8

const isCopy = (diagram: SubDiagram): diagram is Copy => diagram.copyOf !== undefined

/** The copies of a drawing by their originals, in the order of the file. */
export function copiesByOriginal(doc: ArchDocument): Map<string, Copy[]> {
  const all = new Map<string, Copy[]>()
  for (const copy of Object.values(subDiagramsOf(flattenToRoot(doc))).filter(isCopy)) all.set(copy.copyOf, [...(all.get(copy.copyOf) ?? []), copy])
  return all
}

/** Those of some copies of one original that are behind it. `not`: what keeps a copy from being held against it. */
export function behindOf(doc: ArchDocument, copies: readonly Copy[], original: ArchDocument): { behind: Copy[]; not: Array<{ copy: Copy; why: string }> } {
  const prints = new Map<string | undefined, ReturnType<typeof printsOfOriginal>>()
  const behind: Copy[] = []
  const not: Array<{ copy: Copy; why: string }> = []
  for (const copy of copies) {
    const now = prints.get(copy.copyPhase) ?? printsOfOriginal(doc, original, copy.copyPhase)
    prints.set(copy.copyPhase, now)
    if ('ok' in now) not.push({ copy, why: now.why === 'noPhase' ? `that has no phase ${quotedWhole(copy.copyPhase ?? '')} any more` : 'that holds too much for this drawing' })
    else if (isBehind(doc, copy, now as OriginalPrints)) behind.push(copy)
  }
  return { behind, not }
}

/** What the drawing's own check found, with what is said of its copies. */
export function withCopies(answer: CheckAnswer, drawing: ArchDocument, { itself, read, told, unread }: CopiesRead, asked: CheckAsked = {}): CheckAnswer {
  const doc = flattenToRoot(drawing)
  const only = diagramAsked(doc, asked)
  const openers = openersOf(doc)
  const inside = ({ id }: Copy): string => {
    const shape = openers.get(id)?.[0].node
    return shape === undefined ? id : `inside ${shape.label.trim() === '' ? idToCopy(shape.id) : `${show(shape.label)} (${idToCopy(shape.id)})`}`
  }
  const findings: CuredFinding[] = []
  const notes: CheckNote[] = []
  const note = (copies: readonly Copy[], message: string): void => {
    notes.push({ kind: 'copy-original', message, shapes: copies.flatMap(({ id }) => openers.get(id)?.[0].node.id ?? []), ...(copies.length === 1 && { diagram: copies[0].id }) })
  }

  for (const [of, copies] of copiesByOriginal(doc)) {
    const those = only === undefined ? copies : copies.filter(({ id }) => id === only)
    if (those.length === 0 || !told.has(of) || of === itself) continue
    const one = those.length === 1
    const which = one ? `The copy ${inside(those[0])}` : `The copies ${inWords(those.slice(0, COPIES_NAMED).map(({ id }) => id))}${those.length > COPIES_NAMED ? ` and ${those.length - COPIES_NAMED} more` : ''}`
    const found = read.get(of)
    if (unread.includes(of)) note(those, `${which} ${one ? 'was' : 'were'} not held against ${show(of)}: the originals of this drawing are too large together for one check.`)
    else if (!found) note(those, `The original ${show(of)} is not in this workspace. ${which} ${one ? 'stands as it is' : 'stand as they are'}.`)
    else if ('unreadable' in found) note(those, `The original ${show(of)} could not be read: ${showLines(found.unreadable)} ${which} ${one ? 'stands as it is' : 'stand as they are'}.`)
    else {
      const { behind, not } = behindOf(doc, those, found.doc)
      for (const { copy, why } of not) note([copy], `The copy of ${show(of)} ${inside(copy)} was not held against its original: ${why}.`)
      if (behind.length > 0) findings.push(behindFound(doc, behind, found.doc, itself, inside, openers.get(behind[0].id)?.[0].node.id))
    }
  }
  if (findings.length + notes.length === 0) return answer
  const inOne = (diagram: ID | null): number => findings.filter((finding) => (finding.diagram ?? null) === diagram).length
  const curesAsked = findings.length > 0 && asked.cures !== false
  return {
    ...answer,
    findings: [...answer.findings, ...findings.map(({ cures, ...finding }) => ({ ...finding, ...(curesAsked && cures && { cures }) }))],
    ...(notes.length > 0 && { notes: [...(answer.notes ?? []), ...notes] }),
    ...(curesAsked && { fixable: answer.fixable ?? 0, operations: answer.operations ?? [] }),
    checked: answer.checked.map((row) => (inOne(row.diagram) === 0 ? row : { ...row, findings: (row.findings ?? 0) + inOne(row.diagram) })),
  }
}

/** One finding for the copies of one original that are behind it. */
function behindFound(doc: ArchDocument, copies: readonly Copy[], original: ArchDocument, itself: string | null, inside: (copy: Copy) => string, shape: ID | undefined): CuredFinding {
  const [copy] = copies
  const one = copies.length === 1
  const name = `${show(original.name)} (${idToCopy(copy.copyOf)})`
  const which = one ? `The copy of ${name} ${inside(copy)} is behind` : `${copies.length} copies of ${name} are behind: ${showSome(copies, (each) => (each.id === inside(each) ? each.id : `${each.id} ${inside(each)}`), COPIES_NAMED)}`
  const at = { kind: 'copy-behind' as const, shapes: one && shape !== undefined ? [shape] : [], connectors: [], ...(one && { diagram: copy.id }) }
  if (itself !== null && copiesByOriginal(original).has(itself)) return { ...at, message: `${which}. The original has changed, and it holds a copy of this diagram: each would grow at every update. Take one of the two copies out.` }
  const operation: CopyOperation = { op: 'updateFromOriginal', ...(one ? { diagram: copy.id } : { from: copy.copyOf }) }
  const changed = one ? changedInCopy(doc, copy) : undefined
  const mine = changed && changedInWords(changed)
  const stays = `The places and the looks given here stay${mine === undefined ? '' : `, and so does what was changed here (${mine})`}.`
  return {
    ...at,
    message: `${which}${one ? ':' : '.'} ${one ? 'the' : 'The'} original has changed. ${operationWritten(operation)} brings ${one ? 'it' : 'them'} up to date. ${stays}`,
    cures: [{ say: stays, sure: false, operations: [operation] }],
  }
}

/** The diagrams of a workspace whose copies of a diagram are behind it since it was changed. */
export interface CopiesBehind {
  behind: string[]
  /** How many more hold a copy and were not held against it: together they are too large for one answer. */
  notRead?: number
}

/** What an answer of a server says of copies that are behind, read as one of any version may write it. */
export function readCopies(said: unknown): CopiesBehind | undefined {
  if (!isRecord(said) || !Array.isArray(said.behind)) return undefined
  const behind = said.behind.filter((id): id is string => typeof id === 'string')
  return behind.length === 0 ? undefined : { behind, ...(typeof said.notRead === 'number' && { notRead: said.notRead }) }
}

/** The most diagrams that the sentence names. */
const HOLDERS_NAMED = 8

const UPDATE_WRITTEN = '{ "op": "updateFromOriginal" }'

/** What sends the update, by the door that the answer goes out of. */
export type UpdateDoorSaid = ForAll | { door: 'http' }
/** The doors that take one batch for every diagram. */
type ForAll = ({ door: 'cli' } & Typed) | { door: 'mcp' }

const holders = (ids: readonly string[]): string =>
  ids.length > HOLDERS_NAMED ? `${ids.slice(0, HOLDERS_NAMED).map(idToCopy).join(', ')} and ${ids.length - HOLDERS_NAMED} more` : inWords(ids.map(idToCopy))

type Typed = { command: string; place: string }

/** What brings every copy up to date. */
const updateAll = (by: ForAll): string =>
  `This brings every copy up to date: ${by.door === 'mcp' ? `apply_ops {"ids": "all", "ops": [${UPDATE_WRITTEN}]}` : `echo '[{"op":"updateFromOriginal"}]' | ${by.command} apply --all -${by.place}`}`

/** The same for a batch that changed several diagrams: which hold copies that are behind after it. */
export const copiesLeftSaid = (ids: readonly string[], by: ForAll): string => `Copies in ${holders(ids)} are behind their originals now. ${updateAll(by)}`

/** Which diagrams hold a copy of the one that was changed, and what brings those up to date. */
export function copiesBehindSaid({ behind, notRead = 0 }: CopiesBehind, by: UpdateDoorSaid): string {
  const one = behind.length === 1
  const which = holders(behind)
  const head = one ? `A copy of this diagram is in ${which}, and it is behind now.` : `Copies of this diagram are in ${which}, and they are behind now.`
  const left = notRead > 0 ? ` ${notRead} more hold${notRead === 1 ? 's' : ''} a copy and ${notRead === 1 ? 'was' : 'were'} not looked at.` : ''
  if (by.door === 'cli' || (by.door === 'mcp' && !one)) return `${head}${left} ${updateAll(by)}`
  const id = isPlainId(behind[0]) ? behind[0] : '<its id>'
  const sent = by.door === 'mcp' ? `apply_ops {"id": "${id}", "ops": [${UPDATE_WRITTEN}]}` : `POST /api/diagrams/${id}/ops {"ops": [${UPDATE_WRITTEN}]}`
  return `${head}${left} To bring ${one ? 'it' : `the one in ${idToCopy(behind[0])}`} up to date: ${sent}${one ? '' : ', and so for each of the others'}`
}
