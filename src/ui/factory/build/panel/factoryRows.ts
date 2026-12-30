import { doerWords, doesAnothersStep } from '../../../../factory/build'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { hasGlyph } from '../../../../glyphs'
import { DOERS } from '../../../../model/choices'
import { PALETTE } from '../../../../model/defaults'
import { factoryOf, kindsOf, WORK_KINDS } from '../../../../model/factory'
import { newId } from '../../../../model/ids'
import type { ArchDocument, Color, Doer, FactoryDoc, ScenarioChange, WorkKind, WorkKindId } from '../../../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { inOneStep } from '../../../../store/oneStep'
import { useUI } from '../../../../store/uiStore'
import { legendTitle } from '../../legendContent'

/**
 * What "Factory" says and changes without drawing anything (docs/design/ai-factory-build.md, 3.4, "'Factory',
 * with nothing selected"): the office hours, the document's own kinds of work, the line about what takes part
 * and the count of what there is to fix. `FactorySections.tsx` has the components.
 */

/* ------------------------------------------------------------ office hours */

export type Office = FactoryDoc['office']

/** How many shapes work only in the office hours, in words. */
export function keepersWords(graph: FactoryGraph): string {
  let count = 0
  for (const station of graph.stations.values()) if (station.role !== 'none' && station.hours === 'office') count += 1
  if (count === 0) return 'No shape keeps these hours.'
  return count === 1 ? '1 shape keeps these hours.' : `${count} shapes keep these hours.`
}

/**
 * The hours with one of the two changed. A day's work starts before it ends: when one hour is moved past the
 * other, the other gives way by an hour.
 */
export function officeWith(office: Office, change: { from: number } | { to: number }): Office {
  if ('from' in change) {
    const from = Math.min(23, Math.max(0, change.from))
    return { ...office, from, to: Math.max(office.to, Math.min(24, from + 1)) }
  }
  const to = Math.min(24, Math.max(1, change.to))
  return { ...office, to, from: Math.min(office.from, Math.max(0, to - 1)) }
}

/* ----------------------------------------------------------- kinds of work */

/** The glyphs a kind of the document's own is offered, with what each is called. Only those this build draws. */
export const KIND_GLYPHS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'tag', name: 'Tag' },
  { id: 'file', name: 'File' },
  { id: 'file-text', name: 'Written page' },
  { id: 'file-check', name: 'Checked page' },
  { id: 'clipboard-list', name: 'Clipboard' },
  { id: 'message-square', name: 'Speech' },
  { id: 'mail', name: 'Letter' },
  { id: 'send', name: 'Paper plane' },
  { id: 'ticket', name: 'Ticket' },
  { id: 'square-check', name: 'Ticked box' },
  { id: 'git-branch', name: 'Branch' },
  { id: 'git-pull-request', name: 'Pull request' },
  { id: 'package', name: 'Parcel' },
  { id: 'rocket', name: 'Rocket' },
  { id: 'zap', name: 'Bolt' },
  { id: 'bell-ring', name: 'Bell' },
  { id: 'siren', name: 'Siren' },
  { id: 'bug', name: 'Bug' },
  { id: 'lightbulb', name: 'Light bulb' },
  { id: 'stamp', name: 'Stamp' },
  { id: 'hand', name: 'Hand' },
  { id: 'user', name: 'Person' },
  { id: 'database', name: 'Store' },
  { id: 'key-round', name: 'Key' },
].filter((glyph) => hasGlyph(glyph.id))

/** The glyph a kind starts with. */
export const FIRST_GLYPH = KIND_GLYPHS[0]?.id ?? 'square-check'

/** The colours a new kind is given in turn: the hues of the palette first, its greys last. */
const KIND_COLORS: readonly Color[] = [
  ...PALETTE.filter((swatch) => !['white', 'smoke', 'slate', 'ink'].includes(swatch.id)),
  ...PALETTE.filter((swatch) => ['slate', 'smoke', 'white', 'ink'].includes(swatch.id)),
].map((swatch) => swatch.color)

/** The next colour of the palette that no kind of the document's own has; round again when all are taken. */
export function nextKindColor(own: readonly WorkKind[]): Color {
  const taken = new Set(own.map((kind) => kind.color.toLowerCase()))
  return KIND_COLORS.find((color) => !taken.has(color.toLowerCase())) ?? KIND_COLORS[own.length % KIND_COLORS.length]
}

/** A name as kinds are told apart by it: whatever its capitals and its spaces. */
const nameKey = (name: string): string => name.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * A name for a kind that no other kind has, built in or the document's own: the name as it was asked for, or
 * with the next free number after it ("tax form 2"). Two kinds of one name could only be told apart by their
 * colour. `self` is the kind being renamed: its own name is free for it.
 */
export function freeKindName(all: readonly WorkKind[], wanted: string, self?: WorkKindId): string {
  const name = wanted.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name)
  const taken = new Set(all.filter((kind) => kind.id !== self).map((kind) => nameKey(kind.name)))
  if (!taken.has(nameKey(name))) return name
  for (let n = 2; ; n++) {
    // Held to the length a file keeps of a name, the number included.
    const numbered = `${name.slice(0, LIMITS.name - ` ${n}`.length).trimEnd()} ${n}`
    if (!taken.has(nameKey(numbered))) return numbered
  }
}

/** "new kind", or "new kind 2" when a kind is called that already. */
export function nextKindName(all: readonly WorkKind[]): string {
  return freeKindName(all, 'new kind')
}

/** The kind that goes by this name, whatever its capitals; undefined when none does. */
export function kindNamed(all: readonly WorkKind[], name: string): WorkKind | undefined {
  return all.find((kind) => nameKey(kind.name) === nameKey(name))
}

/** "20 built in, 2 of your own". */
export function kindsWords(own: number): string {
  return `${WORK_KINDS.length} built in, ${own === 0 ? 'none' : own} of your own`
}

/** Every diagram of the document once: the one on the stage, those under it, and the others inside shapes. */
function everyDiagram(doc: ArchDocument): Array<Pick<ArchDocument, 'nodes' | 'edges'>> {
  const open = new Set<string | null | undefined>([doc.openDiagramId ?? null, ...(doc.trail ?? []).map((frame) => frame.diagramId)])
  return [doc, ...(doc.trail ?? []), ...Object.values(doc.diagrams ?? {}).filter((diagram) => !open.has(diagram.id))]
}

/**
 * What names a kind in the drawings of the whole document: how many connectors carry it ("Carries"), how many
 * hand-offs take only it ("Takes only") and how many shapes make it ("Sends", "Turns it into").
 */
export function usesOfKind(doc: ArchDocument, id: WorkKindId): { connectors: number; takers: number; shapes: number } {
  let connectors = 0
  let takers = 0
  let shapes = 0
  for (const diagram of everyDiagram(doc)) {
    for (const edge of Object.values(diagram.edges)) {
      if (edge.factory?.carries === id) connectors += 1
      if (edge.factory?.only === id) takers += 1
    }
    for (const node of Object.values(diagram.nodes)) if (node.factory?.makes === id) shapes += 1
  }
  return { connectors, takers, shapes }
}

/** What is said when a kind that was in use is removed: how many go back to what they had before. */
export function removedWords(name: string, uses: { connectors: number; takers?: number; shapes: number }): string | null {
  const takers = uses.takers ?? 0
  const parts: string[] = []
  if (uses.connectors > 0) parts.push(uses.connectors === 1 ? '1 connector that carried it' : `${uses.connectors} connectors that carried it`)
  if (takers > 0) parts.push(takers === 1 ? '1 hand-off that took only it' : `${takers} hand-offs that took only it`)
  if (uses.shapes > 0) parts.push(uses.shapes === 1 ? '1 shape that made it' : `${uses.shapes} shapes that made it`)
  if (parts.length === 0) return null
  const many = uses.connectors + takers + uses.shapes > 1
  // A connector carries a kind, a hand-off takes one and a shape makes one: "had" is true of them all.
  const before = parts.length > 1 || uses.shapes > 0 ? 'had' : takers > 0 ? 'took' : 'carried'
  const listed = parts.length > 2 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join(' and ')
  return `Removed the kind "${name}". ${listed} ${many ? 'go' : 'goes'} back to what ${many ? 'they' : 'it'} ${before} before.`
}

/**
 * No hand-off goes on taking only a kind that is gone (docs/design/ai-factory-spec.md, 3.3: `only` is a known
 * kind, else ''; such a hand-off would take no work at all): every hand-off that took only this kind takes
 * work of any kind again, in every diagram of the document, and a change of a scenario or of a what-if that
 * set it sets it no longer; a change that set nothing else is taken out. The store's
 * `removeWorkKind` does this for what carried the kind and for what made it; where it has done it for "Takes
 * only" as well, nothing is left for this to change.
 */
function releaseTakers(id: WorkKindId): void {
  const names = (change: ScenarioChange): boolean => (change.set as { only?: WorkKindId | '' }).only === id
  const without = (changes: ScenarioChange[]): ScenarioChange[] =>
    changes.filter((change) => {
      if (!names(change)) return true
      delete (change.set as { only?: WorkKindId | '' }).only
      return Object.keys(change.set).length > 0
    })
  useDoc.getState().apply((draft) => {
    for (const diagram of [draft, ...(draft.trail ?? []), ...Object.values(draft.diagrams ?? {})]) {
      for (const edge of Object.values(diagram.edges)) {
        if (edge.factory?.only !== id) continue
        delete edge.factory.only
        if (Object.keys(edge.factory).length === 0) delete edge.factory
      }
    }
    for (const scenario of draft.factory?.scenarios ?? []) {
      if (scenario.changes.some(names)) scenario.changes = without(scenario.changes)
      for (const whatIf of scenario.whatIfs ?? []) if (whatIf.changes.some(names)) whatIf.changes = without(whatIf.changes)
    }
  })
}

/**
 * Removes one of the document's own kinds, in one undo step, and says how many connectors, hand-offs and
 * shapes go back to what they had: what carried it, what took only it and what made it.
 */
export function removeKind(kind: WorkKind): void {
  const said = removedWords(kind.name, usesOfKind(useDoc.getState().doc, kind.id))
  inOneStep(() => {
    useDoc.getState().removeWorkKind(kind.id)
    releaseTakers(kind.id)
  })
  if (said) useUI.getState().toast(said)
}

/**
 * Adds a kind of the document's own in the next free colour: called "new kind", or by the name given, with a
 * number after it when another kind has that name. Its id, or null when there is no room.
 */
export function addKind(name?: string): WorkKindId | null {
  const { doc, setWorkKind } = useDoc.getState()
  const own = factoryOf(doc).kinds
  if (own.length >= FACTORY_LIMITS.kinds) return null
  const id = newId('kind')
  setWorkKind({ id, name: freeKindName(kindsOf(doc), name?.trim() || 'new kind'), color: nextKindColor(own), glyph: FIRST_GLYPH })
  return id
}

/** Renames one of the document's own kinds; a name another kind has gets a number after it. Nothing for no name. */
export function renameKind(kind: WorkKind, wanted: string): void {
  if (wanted.replace(/\s+/g, ' ').trim() === '') return
  const { doc, setWorkKind } = useDoc.getState()
  const name = freeKindName(kindsOf(doc), wanted, kind.id)
  if (name !== kind.name) setWorkKind({ ...kind, name })
}

/** True when the document has room for one more kind of its own. */
export function hasRoomForKind(doc: ArchDocument): boolean {
  return factoryOf(doc).kinds.length < FACTORY_LIMITS.kinds
}

/* --------------------------------------------------------- what takes part */

/**
 * What a press on the line about what takes part does, as its tooltip says it: it sets the lens "Who does the
 * work" (docs/design/ai-factory-spec.md, 8.4). The lens is the one every view has (2.7): the legend names it,
 * and the tooltip says what the legend's button then reads.
 */
export const TAKES_PART_TIP = legendTitle('by')

/** "3 workers that do a stage": the workers that a blueprint's stages hold, as the count of what takes part names them. */
const heldWords = (count: number): string => (count === 1 ? '1 worker that does a stage' : `${count} workers that do a stage`)

/**
 * "42 shapes take part: 12 by agents, 4 by code, 3 by people, 23 systems." For the diagram on the stage. A worker
 * that a blueprint's stage holds takes part and is no step of its own: the stage is the step by an agent, and the
 * worker is counted last, as what it is ("..., 3 workers that do a stage.").
 */
export function takesPartWords(graph: FactoryGraph, scope: string): string | null {
  const counts: Record<Doer, number> = { agent: 0, code: 0, person: 0, system: 0 }
  let all = 0
  let held = 0
  for (const station of graph.stations.values()) {
    if ((station.parent ?? '') !== scope || station.role === 'none') continue
    all += 1
    if (doesAnothersStep(station, graph)) held += 1
    else if (station.by in counts) counts[station.by] += 1
  }
  if (all === 0) return null
  const parts = DOERS.filter((by) => counts[by] > 0).map((by) => doerWords(by, counts[by]))
  if (held > 0) parts.push(heldWords(held))
  return `${all === 1 ? '1 shape takes part' : `${all} shapes take part`}: ${parts.join(', ')}.`
}

/* ----------------------------------------------------------- only explains */

/** The row of the setting `explains`, and what it does. */
export const ONLY_EXPLAINS = 'Only explains'
export const ONLY_EXPLAINS_MEANS = 'For a drawing that nobody runs. Nothing about running it is listed to fix, and its stories still play.'

/* ------------------------------------------------------- check the factory */

/** "2 to fix, 4 ideas". */
export function findingsWords(found: { toFix: number; ideas: number }): string {
  const ideas = found.ideas === 0 ? '' : found.ideas === 1 ? '1 idea' : `${found.ideas} ideas`
  const toFix = found.toFix === 0 ? 'Nothing to fix' : `${found.toFix} to fix`
  return ideas ? `${toFix}, ${ideas}` : toFix
}
