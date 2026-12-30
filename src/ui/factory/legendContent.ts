import { LENSES } from '../../factory/lenses'
import type { LensReading } from '../../factory/lenses'
import { runNumbersShown } from '../../factory/runNumbers'
import { STOP_WORDS } from '../../factory/waits'
import type { WaitCause } from '../../factory/waits'
import { formatCount } from '../../factory/words'
import { factoryOf, workKind } from '../../model/factory'
import type { ArchDocument, Color, FactoryRun, RunItem, WorkKindId } from '../../model/types'
import { CAUSE_GLYPHS } from '../../scene/factory/waitRules'
import { SIGNS_FOR_WAITING } from '../../factory/words/shellNames'
import type { FactoryLens } from '../../store/uiStore'
import { shapesShow } from './shellWords'

/**
 * What the legend says (docs/design/ai-factory-spec.md, 2.7 and 6.5), worked out once for its two painters: the
 * card at the bottom left of the stage (`Legend.tsx`) and the plate the scene draws there while a picture or a
 * video is captured and while presenting (`src/scene/factory/LegendPlate.tsx`). The lens's name, a line for
 * each of its groups, what the lens reads from the drawing, and the kinds of work of the run. After it, what
 * only the card needs: which groups a press on a line lights, and the room the card has on the stage.
 *
 * Pure: no React, no store, no DOM. It writes no sentence: the names and the sentences are the lenses'
 * (`src/factory/lenses`), a kind's name, colour and glyph the document's (`workKind`), the words for why work
 * waits the one table's (`STOP_WORDS` of `src/factory/waits`), and the glyph of each cause the signs' own
 * (`CAUSE_GLYPHS` of `src/scene/factory/waitRules.ts`: a sign, a held tile and the legend cannot differ). One
 * line is its own to word, for both painters: how many signs and ties are shown where some gave way
 * (`legendShown`, its numbers through `src/factory/words`).
 */

export interface LegendContent {
  /** "Shapes show: Memory and context"; for the lens Nothing, "Shapes show: nothing". */
  title: string
  /** One line for each group of the lens, in the reading's order. `lit`: not stepped back by a group lit alone. */
  groups: Array<{ id: string; name: string; color: Color | null; count: number; lit: boolean }>
  /** The reading's sentences, two at most. */
  says: string[]
  /** What the lens found that is worth a look, as the reading gives it: who draws it asks advice for the finding. */
  found: Array<{ say: string; finding?: string }>
  /** The kinds of work of the run, the most frequent first, six at most; none while no run is on the stage. */
  kinds: Array<{ id: WorkKindId; name: string; color: Color; glyph: string }>
}

/** The legend lists this many kinds of work at most (2.7). */
export const LEGEND_KINDS = 6
/** The legend prints this many of a lens's sentences at most (2.7). */
export const LEGEND_SENTENCES = 2

/** "Shapes show: " and the name as the list of lenses has it; the lens Nothing reads "Shapes show: nothing" (2.7). */
export function legendTitle(lens: FactoryLens): string {
  return shapesShow(lens === 'none' ? 'nothing' : (LENSES.find((one) => one.id === lens)?.name ?? lens))
}

/**
 * How many items of a record were of each kind, as far as the record has been read. A record that is still
 * being worked out is one object that grows (`Simulation.run`), and a week's run has 150,000 items, so what
 * was counted is kept and only what is new is read: the items that came since, and the ones that were still
 * in the factory, which may have become something else.
 */
interface Tally {
  /** The items before this place have been counted. */
  next: number
  /** The items that had not ended when they were counted, each with how many of its kinds were counted. */
  open: Array<{ at: number; seen: number }>
  /** In the order the kinds first came into the record. */
  counts: Map<WorkKindId, number>
}

const tallies = new WeakMap<RunItem[], Tally>()

/** Counts the kinds an item has become since `seen` of them were counted: each kind once for an item. */
function countItem(item: RunItem, seen: number, counts: Map<WorkKindId, number>): void {
  for (let i = seen; i < item.kinds.length; i++) {
    const kind = item.kinds[i][1]
    let before = false
    for (let j = 0; j < i && !before; j++) before = item.kinds[j][1] === kind
    if (!before) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
}

/**
 * One count for every item of the run, a call too, that was of the kind at any time (`RunItem.kinds`), by the
 * id the record has. In the order the kinds first appear in the record.
 */
export function kindCounts(run: Pick<FactoryRun, 'items'>): ReadonlyMap<WorkKindId, number> {
  const { items } = run
  let tally = tallies.get(items)
  // A list that is shorter than what was counted is not the record that grew: it is read from its start.
  if (!tally || tally.next > items.length) {
    tally = { next: 0, open: [], counts: new Map() }
    tallies.set(items, tally)
  }
  const { counts } = tally
  if (tally.open.length > 0) {
    const still: Tally['open'] = []
    for (const entry of tally.open) {
      const item = items[entry.at]
      if (item.kinds.length > entry.seen) countItem(item, entry.seen, counts)
      if (item.ended === null) still.push({ at: entry.at, seen: item.kinds.length })
    }
    tally.open = still
  }
  for (let at = tally.next; at < items.length; at++) {
    const item = items[at]
    countItem(item, 0, counts)
    if (item.ended === null) tally.open.push({ at, seen: item.kinds.length })
  }
  tally.next = items.length
  return counts
}

/**
 * The kinds of work of a run as the legend lists them: the most frequent first, six at most, each with the
 * name, the colour and the glyph the document gives it. Of two that are as frequent, a kind of the document's
 * own comes before a built-in one (a kind a person made is the one whose colour nobody knows yet: in a run of
 * one piece of work, where most kinds have one item, it is not the one the six leave out), and then the one
 * that came into the record first. A kind the document does not know reads as a task, on the stage and here
 * (core 2.4), so it is counted with the tasks and listed once. A story that says only what the drawing says
 * (../../factory/runNumbers.ts) lists the document's own kinds alone.
 */
export function legendKinds(doc: ArchDocument, run: Pick<FactoryRun, 'items'> | null): LegendContent['kinds'] {
  if (!run) return []
  const own = new Set<WorkKindId>(factoryOf(doc).kinds.map((kind) => kind.id))
  const byKind = new Map<WorkKindId, { kind: LegendContent['kinds'][number]; count: number; own: boolean; first: number }>()
  let first = 0
  for (const [id, count] of kindCounts(run)) {
    const kind = workKind(doc, id)
    if (!runNumbersShown() && !own.has(kind.id)) continue
    const entry = byKind.get(kind.id)
    if (entry) entry.count += count
    else byKind.set(kind.id, { kind: { id: kind.id, name: kind.name, color: kind.color, glyph: kind.glyph }, count, own: own.has(kind.id), first: first++ })
  }
  return [...byKind.values()]
    .sort((a, b) => b.count - a.count || Number(b.own) - Number(a.own) || a.first - b.first)
    .slice(0, LEGEND_KINDS)
    .map((entry) => entry.kind)
}

/**
 * The legend for a lens, what it reads (`lensReading()`; null for a lens that only prints on shapes), the
 * groups that are lit alone (`useRun.lensGroups`; null: all of them), the document and the run on the stage.
 *
 * A reading of another lens than the one named is not this lens's and is left out. Groups that are named as
 * lit and are not groups of the reading light nothing: with none of the reading's own among them, all are lit.
 */
export function legendOf(lens: FactoryLens, reading: LensReading | null, lit: readonly string[] | null, doc: ArchDocument, run: FactoryRun | null): LegendContent {
  const read = reading !== null && reading.lens === lens ? reading : null
  const alone = lit === null || read === null ? [] : read.groups.filter((group) => lit.includes(group.id)).map((group) => group.id)
  return {
    title: legendTitle(lens),
    groups: (read?.groups ?? []).map((group) => ({
      id: group.id,
      name: group.name,
      color: group.color,
      count: group.count,
      lit: alone.length === 0 || alone.includes(group.id),
    })),
    says: (read?.says ?? []).slice(0, LEGEND_SENTENCES),
    found: (read?.found ?? []).map((line) => (line.finding === undefined ? { say: line.say } : { say: line.say, finding: line.finding })),
    kinds: legendKinds(doc, run),
  }
}

/* ------------------------------------------------------------------ what work waits for */

/**
 * One of the three signs of the block's first line (ai-factory-toc.md, T2.5), drawn as the stage draws it:
 * the dotted disc with its glyph, the filled disc with a glyph knocked out of it, the
 * chevrons that end in a bar.
 */
export interface LegendSign {
  sign: 'waits' | 'holds' | 'tie'
  /** The chapter's words: "waits", "holds work up", "waits for". */
  name: string
  /** The owner's word, said in brackets after it: "blocked", "blocking"; null for the way between them. */
  also: string | null
  /** The glyph the sample carries, as a sign on the stage carries one; null for the tie. */
  glyph: string | null
}

/** What the block's line names: one of the three signs, or the ring of a shape at work. */
export type LegendName = LegendSign['sign'] | 'work'

/**
 * The legend's block of what work waits for (T2.5), worked out once for its two painters: the card and the
 * plate. Its first line lists a sign from its first time on the open board (this diagram in this view) in this run and keeps it
 * there until the run goes, so that it names nothing that was never on that board, grows while a run plays and never
 * flickers; the rest only while a sign is on the stage.
 */
export interface LegendWaits {
  /** Whether the signs are shown (`useUI.waits`): what the eye at the end of the first line says and turns. */
  on: boolean
  /**
   * The signs the first line lists, in their order: each from its first time on the stage in this run; all
   * three while the signs are turned off, since the line then says what its eye turns on again. The eye stands
   * at the end of a line that lists one, and nowhere while it lists none.
   */
  signs: readonly LegendSign[]
  /** Whether the line ends with the ring's "at work": from the first ring a shape wore in this run. */
  work: boolean
  /** Each glyph that is on the stage with its word ("closed", "every place taken"), four at the most. */
  causes: Array<{ cause: WaitCause; glyph: string; word: string }>
  /**
   * The block's last line, only where something gave way, so that what is missing is not read as "nothing
   * waits" (`legendShown`): "5 of 14 ties shown", "24 of 31 signs shown", or both in one line.
   */
  shown: string | null
  /**
   * The cause in words, one sentence (`sayLegend`): "Reviewers sets the pace: 403 wait, closed until Mon 09:00."
   * It is never folded away: the block's short form keeps it, under the line of the signs.
   */
  says: string | null
}

/** The legend names this many glyphs at most (T2.5). */
export const LEGEND_CAUSES = 4

/** The tooltip of the block's first line (T2.5). */
export const LEGEND_WAITS_ABOUT = `The ${SIGNS_FOR_WAITING}: what is blocked, what blocks it, and the way between them.`

/** What the list of the signs is called when it is read out. */
export const LEGEND_WAITS_NAME = `The ${SIGNS_FOR_WAITING}`

/** The end of the signs' line: what the ring round a shape says (it marks the shape that is working now). */
export const LEGEND_AT_WORK = 'at work'

/** What the line's tooltip says of it. */
export const LEGEND_AT_WORK_ABOUT = 'A shape wears this ring for as long as it is working on something.'

/** The first line: "waits (blocked) · holds work up (blocking) · waits for", each with its sample (T2.5). */
export const LEGEND_SIGNS: readonly LegendSign[] = Object.freeze([
  Object.freeze({ sign: 'waits', name: 'waits', also: 'blocked', glyph: CAUSE_GLYPHS.answer }),
  Object.freeze({ sign: 'holds', name: 'holds work up', also: 'blocking', glyph: CAUSE_GLYPHS.full }),
  Object.freeze({ sign: 'tie', name: 'waits for', also: null, glyph: null }),
] satisfies LegendSign[])

/**
 * The first line in words, as T2.5 has it: "waits (blocked) · holds work up (blocking) · waits for". `short`:
 * the names alone, "waits · holds work up · waits for": what the block keeps of the line where the stage
 * leaves it one row and it has no sentence to say (the owner's two words are then in the line's tooltip).
 */
export function legendSignsLine(signs: readonly LegendSign[], short = false): string {
  return signs.map((sign) => (short || sign.also === null ? sign.name : `${sign.name} (${sign.also})`)).join(' · ')
}

/** What the stage says of the signs on it (`stageWaits()` of src/factory/stage.ts). */
export interface StageWaits {
  any: boolean
  causes: readonly WaitCause[]
  shown: string | null
  says: string | null
  /** Which signs, and whether the ring of a shape at work, have been on the open board (this diagram in this view) since the run on it came: in the order they first came there. */
  seen: readonly LegendName[]
}

/**
 * How many of the "waits" signs on screen the scene drew, where some gave way (T2.7: over twenty-four of them
 * those farthest from the camera go): what `signsShown()` of src/scene/factory/waitSource.ts answers.
 */
export interface SignsShown {
  shown: number
  of: number
}

/** A line as it is said: without the space round it; null for none. */
function said(text: string | null | undefined): string | null {
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : null
}

/**
 * The block's last line (T2.5, T2.7; worded): "24 of 31 signs shown" where "waits"
 * signs gave way, "5 of 14 ties shown" where ties are left out, and both in one line where both are: "24 of 31
 * signs · 5 of 14 ties shown". Null where nothing is left out: no line.
 *
 * `signs`: the scene's count; one that leaves nothing out (or is no count) says nothing. `ties`: the stage's
 * own count as the stage says it (`stageWaits().shown`, T9.3: "5 of 14 shown"); here it is given its noun,
 * since on this line it may stand beside the signs' count.
 */
export function legendShown(signs: SignsShown | null | undefined, ties: string | null | undefined): string | null {
  const some =
    signs && Number.isInteger(signs.shown) && Number.isInteger(signs.of) && signs.shown >= 0 && signs.shown < signs.of
      ? `${formatCount(signs.shown)} of ${formatCount(signs.of)} signs`
      : null
  const left = said(ties)
  const tied = left === null ? null : /\bties\b/.test(left) ? left : left.replace(/\s+shown$/, ' ties shown')
  if (some === null) return tied
  if (tied === null) return `${some} shown`
  // One "shown" for both, at the end of the line; a count the stage words some other way keeps its own words.
  return /\sshown$/.test(tied) ? `${some} · ${tied}` : `${some} shown · ${tied}`
}

/**
 * The block for the run on the stage, whether the signs are shown, what the stage says of them, and how many
 * of them the scene drew where some gave way (`signs`; absent or null: all of them).
 *
 * Null with no run on the stage (and for a picture with the run left out, whose painter hands in none), and
 * while the signs are shown and the open board has shown neither a sign nor a ring in this run: no block.
 * With the signs turned off the first line alone, the three signs whatever was seen: its eye turns them on again.
 * Else the signs that have been on that board in this run; and while one is on it: each cause once, in the stage's
 * order, four at the most (a cause the table of words does not know is left out), how many signs and ties are
 * shown where some are left out, and the stage's sentence.
 */
export function legendWaits(run: FactoryRun | null, on: boolean, stage: StageWaits, signs?: SignsShown | null): LegendWaits | null {
  if (!run) return null
  const work = stage.seen.includes('work')
  if (!on) return { on, signs: LEGEND_SIGNS, work, causes: [], shown: null, says: null }
  const listed = LEGEND_SIGNS.filter((sign) => stage.seen.includes(sign.sign))
  if (listed.length === 0 && !work) return null
  if (!stage.any) return { on, signs: listed, work, causes: [], shown: null, says: null }
  const causes: LegendWaits['causes'] = []
  for (const cause of stage.causes) {
    if (causes.length >= LEGEND_CAUSES) break
    if (!Object.hasOwn(STOP_WORDS, cause) || causes.some((one) => one.cause === cause)) continue
    causes.push({ cause, glyph: CAUSE_GLYPHS[cause], word: STOP_WORDS[cause] })
  }
  return { on, signs: listed, work, causes, shown: legendShown(signs, stage.shown), says: said(stage.says) }
}

/** The reason a block that names none yet is reckoned with: one row of them, whichever it is. */
const A_CAUSE: LegendWaits['causes'][number] = Object.freeze({ cause: 'closed', glyph: CAUSE_GLYPHS.closed, word: STOP_WORDS.closed })

/**
 * The block as it may come to be while its run is on the stage: what the card reckons its
 * room by, so that nothing the run brings later takes the room of what the legend has named. All three signs and
 * "at work"; the reasons on the stage now, one at the least (a sign never comes without its reason); how many are
 * shown, where that is said now; and the sentence that is said now. `says` null: none is said yet, and the card
 * reckons with the two rows that a sentence takes. `waits`: the block as it is listed now, null while it lists
 * nothing.
 */
export function legendWaitsDue(on: boolean, waits: LegendWaits | null): LegendWaits {
  const causes = waits !== null && waits.causes.length > 0 ? waits.causes : [A_CAUSE]
  return { on, signs: LEGEND_SIGNS, work: true, causes, shown: waits?.shown ?? null, says: waits?.says ?? null }
}

/** `sayLegend`'s sentence of the bottleneck with how many wait: "Reviewers sets the pace: 403 wait, closed until Mon 09:00." */
const PACE_WITH_COUNT = /^(.+ sets the pace): \d[\d,.\u00a0\u202f ]* waits?, (\S.*)$/

/**
 * The sentence as the block's one ROW says it (`waitsRowFits`), where a row of the card holds about thirty-five
 * letters of it: without how many wait, so that what the row cuts off last is the cause and its hour, not
 * first. "Reviewers sets the pace: 403 wait, closed until Mon 09:00." reads "Reviewers sets the pace: closed
 * until Mon 09:00.", the lead's own example of the line that is kept; the count stands beside
 * the sign and under the shape, and the row's tooltip says the sentence whole.
 *
 * Nothing is written here: the words are `sayLegend`'s, one clause of them is left out, and only where the
 * sentence has that very form (a test holds it against the writer). Null: it has no shorter way, and the row
 * says it as it is.
 */
export function legendBrief(says: string | null | undefined): string | null {
  const whole = said(says)
  const found = whole === null ? null : PACE_WITH_COUNT.exec(whole)
  return found ? `${found[1]}: ${found[2]}` : null
}

/**
 * Whether the kinds of work go onto the title's line (T3.2 draws them there): the card holds more than the
 * stage leaves it room for, so that what stands under the title is cut, and with it the row of the kinds, which
 * comes last there (under the lens after a rule; with the lens Nothing after the title, on as many rows as they
 * take). A row of which a sliver shows names nothing: on the title's line every kind is whole or counted.
 *
 * `over`: by how many pixels what the card and its list hold is taller than what they are given (they scroll).
 * A card that is not measured (nothing is taller than anything) keeps the kinds where they are. The card asks
 * once after its room, its lens or its kinds changed, with everything in its place, and keeps the answer until
 * one of them changes again (Legend.tsx): the answer changes what is measured, so it is not asked of itself.
 */
export function kindsAbove(over: number): boolean {
  return over > 0.5
}

/**
 * Whether the block is drawn in its short form (T2.5: "at 1280 × 720 the block folds … while a stage card is
 * unfolded on the same edge"): the line of the signs that have been on the stage, and under it the sentence.
 * `room` is the height the stage leaves the legend; `need` the legend's own height with the block whole AS IT MAY
 * COME TO BE while its run is on the stage (`legendWaitsDue`), not as it is listed at that moment.
 *
 * It folds where that has no room: from the run's first drawing, so that a sign's coming never folds it; or
 * later, when a row that could not be reckoned with or a card that grows over the legend takes the room. While
 * the playhead moves (`moving`) a folded block stays folded: one that unfolded would take the line a person is
 * reading from under their eyes. At rest it unfolds when the room holds the whole block
 * again with a line to spare, so that a room at the edge does not make the block flicker between the two. A
 * legend that is not measured yet (a room of 0) is drawn whole.
 */
export function waitsFold(now: boolean, room: number, need: number, moving: boolean): boolean {
  if (now && moving) return true
  if (!(room > 0)) return false
  return now ? need + LEGEND_SPARE > room : need > room + 0.5
}

/** The room the block wants beyond its own height before it unfolds again. */
export const LEGEND_SPARE = 4

/**
 * Whether the block as one line leaves out how many are shown ("5 of 14 ties shown"), which it says under its
 * sentence where the room holds one row more. `card`: the card's height as it is drawn; `over`: by how much
 * what it holds is taller than that (it scrolls); `row`: one row of its text.
 *
 * Left out when the card would scroll with it; said again as soon as the room has that row (`LEGEND_EDGE`).
 * A card that is not measured yet says it.
 */
export function waitsBrief(now: boolean, room: number, card: number, over: number, row: number): boolean {
  if (!(room > 0)) return false
  return now ? room - card < row + LEGEND_EDGE : over > 0.5
}

/**
 * What the room must hold beyond a row before the count is said in it again: a pixel, which is what two
 * measures rounded to whole pixels can differ by. No more: where ties are left out the count is said wherever
 * it has its row (T2.5: "so that a missing tie is not read as nothing waits").
 */
export const LEGEND_EDGE = 1

/**
 * How many rows the sentence keeps where the block is one line and the card would still be taller than its
 * room (a sentence of three rows under a view's card that leaves the legend 77 px): the rows that fit, one at
 * the least; its tooltip then says it whole. Null: all of its rows fit, or nothing is measured yet.
 *
 * `fixed`: the card's height without the sentence's rows, without the names that stand over it and without what
 * the lens lists, which give way before the sentence does (`waitsNameRows`); `natural`: the sentence's own height,
 * all of its rows; `row`: one row of its text.
 * The answer does not depend on how many rows the sentence is drawn with now, so it is the same whichever way
 * it is come to.
 */
export function waitsRows(room: number, fixed: number, natural: number, row: number): number | null {
  if (!(room > 0) || !(row > 0) || !(natural > 0)) return null
  const fits = Math.max(1, Math.floor((room - fixed + 0.5) / row))
  return Math.round(natural / row) > fits ? fits : null
}

/** The names in the order the line draws them: the three signs, and "at work" at its end. */
const LINE_ORDER: readonly LegendName[] = Object.freeze([...LEGEND_SIGNS.map((sign) => sign.sign), 'work'])

/**
 * How many rows the short form's line of names has over its sentence: the rows that the
 * room leaves once the sentence stands whole, so that a name never takes a row from the sentence. `left`: the room
 * less the card with the sentence whole and no name over it; `row`: one row of names; `gap`: what lies between
 * two rows. The half pixel is what `waitsRows` allows measures in whole pixels too. Null: no row is measured yet,
 * and the line is drawn as it is listed.
 */
export function waitsNameRows(left: number, row: number, gap: number): number | null {
  if (!(row > 0)) return null
  return Math.max(0, Math.floor((left + gap + 0.5) / (row + gap)))
}

/**
 * Which names the line keeps in those rows. They are tried in the order they were first on the stage (`seen`), and
 * each stands where the line with it, in the line's own order and wrapped as the browser wraps it, still fits
 * `rows` rows of `room` px with `gap` between two names. So a name that stands never gives its place to one that
 * came later (nothing named goes), and a later one that finds no place is not
 * named until the room grows. `widths`: each name with its sample, in whole pixels.
 */
export function waitsNamed(seen: readonly LegendName[], widths: Readonly<Record<LegendName, number>>, room: number, gap: number, rows: number): LegendName[] {
  const kept: LegendName[] = []
  for (const name of seen) {
    const line = LINE_ORDER.filter((one) => one === name || kept.includes(one))
    if (rowsWrapped(line.map((one) => widths[one]), room, gap) <= rows) kept.push(name)
  }
  return kept
}

/** What a width measured in whole pixels may be short by. */
const ROUNDED = 0.5

/** How many rows names of these widths take in a line that wraps: a name goes to the next row where it does not fit after the last. */
function rowsWrapped(widths: readonly number[], room: number, gap: number): number {
  let rows = 0
  let used = 0
  for (const width of widths) {
    const wide = width + ROUNDED
    if (rows > 0 && used + gap + wide <= room) {
      used += gap + wide
    } else {
      rows += 1
      used = wide
    }
  }
  return rows
}

/* ------------------------------------------------------------------ the groups that are lit */

/**
 * What is lit after a press on a group's line (2.7). A click lights that group alone, and on the only lit
 * group lights all again; with `add` (Shift) the group is added to the lit ones, or taken out of them.
 * `alone`: the groups that are lit alone now, none when all are. Null: all of them, as the store has it.
 */
export function litAfter(alone: readonly string[], group: string, add: boolean): string[] | null {
  const next = add
    ? alone.includes(group)
      ? alone.filter((id) => id !== group)
      : [...alone, group]
    : alone.length === 1 && alone[0] === group
      ? []
      : [group]
  return next.length > 0 ? next : null
}

/* ------------------------------------------------------------------ the room the card has */

/** A box on the stage, in pixels from the stage's top left corner. */
export interface StageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * The card is never wider than this (2.2; 240 px until 25 November 2026): its longest title, "Shapes show: What
 * leaves a record", stands whole beside the fold mark, also where the kinds of a run are counted on its line.
 */
export const LEGEND_WIDTH = 256
/** The title's line with the card's padding and hairlines: the least the card is given. */
export const LEGEND_LINE = 34
/** Kept between the card and whatever else floats on the stage. */
export const LEGEND_GAP = 8
/** One line under the title's with the room the card keeps round it: the least of the rest that is worth showing. */
export const LEGEND_LEAST = 30

/**
 * Whether a room this tall holds more than the title's line: at least one line under it. Where it does not
 * (a view's card takes the column of a short stage), the card keeps its title's line alone and says so,
 * rather than show a strip of a few pixels to scroll the rest in.
 */
export function legendHasRoom(height: number): boolean {
  return height >= LEGEND_LINE + LEGEND_LEAST
}

/** The block of what work waits for as one row under the title's line: its hairline and a small control. */
export const LEGEND_WAITS_ROW = 25

/**
 * Whether a room that is too short for a line of the lens under the title's (`legendHasRoom`) still holds the
 * title's line and the block of what work waits for as ONE ROW: the sentence cut to that row, and the eye. So
 * the block does not go where a view's card leaves the legend a few pixels less (Bottleneck's with its dock
 * open in a window of 1280 by 720: 61 px), and its sentence is never folded away.
 */
export function waitsRowFits(height: number): boolean {
  return height >= LEGEND_LINE + LEGEND_WAITS_ROW
}

/** The block of what work waits for with its sentence whole: the sentence on its two rows, with the eye. */
export const LEGEND_SENTENCE = 40

/**
 * Whether a room holds the title's line and the block with its sentence WHOLE, on its two rows, with the eye and
 * with the air the block has: 74 px. A view's card keeps that much for the legend where it can, and is short by
 * itself for it (it adds the same two numbers). Under that the block is drawn
 * close (`waitsSnug`), and under a line of the lens as one row (`waitsRowFits`).
 */
export function waitsSentenceFits(height: number): boolean {
  return height >= LEGEND_LINE + LEGEND_SENTENCE
}

/** The block in its short form with the line of the signs in one row over the sentence's two: 56.4 px as it is drawn. */
export const LEGEND_NAMES_OVER = 57

/**
 * Whether a room holds the title's line and the block's short form with the line of the signs OVER the sentence
 * whole on its two rows: 91 px. In a smaller room the two rows are the sentence's
 * (it is what Simulate and Bottleneck are for, and it names what holds work up itself), and the line of
 * the signs stands only while no sentence is said, as it did before the short form named what has been seen. How
 * many rows the line has in a room that holds it is `waitsNameRows`'s to say.
 */
export function waitsNamesFit(height: number): boolean {
  return height >= LEGEND_LINE + LEGEND_NAMES_OVER
}

/** The block drawn close (`waitsSnug`): its hairline and the sentence's two rows, 15 px apart, with no air of their own. */
export const LEGEND_SENTENCE_SNUG = 30

/**
 * Whether the block is drawn close: the room holds a line under the title's (`legendHasRoom`) and not the
 * sentence on its two rows with the block's air (`waitsSentenceFits`), which is 64 px to 73. That is what a
 * view's card leaves the legend in a window of 1280 by 720 where it cannot be shorter (Bottleneck's with its dock
 * open: 67 px; Simulate's short card with a what-if: 64 px), and the sentence was cut to one row there. Drawn
 * close, the block gives up its air and the card half of its lower margin (legend.css): the title's line and two
 * rows are `LEGEND_LINE + LEGEND_SENTENCE_SNUG`, the least room the block is drawn in at all, so wherever it is
 * drawn a sentence of two rows is whole. A room that is not measured (0) is not close.
 */
export function waitsSnug(height: number): boolean {
  return legendHasRoom(height) && !waitsSentenceFits(height)
}

/**
 * How wide and how tall the card may be, and how far above the stage's lower edge it stands, so that it lies
 * on nothing else that floats there (the playback bar, the view controls, the open view's card, the
 * breadcrumb, the welcome card, the view cube). `at`: where the stylesheet puts it, its left margin and its
 * lower edge above the stage's, which is the playback bar's row and is never gone under.
 *
 * Whatever reaches into that row under the card lifts the card above itself; whatever stands above it in
 * the card's column is where the card ends, and past that room the card scrolls inside itself. The title's
 * line is always given.
 */
export function legendRoom(
  stage: { width: number; height: number },
  at: { left: number; bottom: number },
  others: readonly StageBox[],
): { width: number; height: number; bottom: number } {
  const width = Math.max(0, Math.min(LEGEND_WIDTH, stage.width - 2 * at.left))
  const column = others.filter((box) => box.right > at.left && box.left < at.left + LEGEND_WIDTH && box.bottom > box.top)
  let bottom = at.bottom
  for (const box of column) {
    // In the bottom row, or reaching into it: the card stands above it.
    if (box.bottom > stage.height - at.bottom) bottom = Math.max(bottom, stage.height - box.top + LEGEND_GAP)
  }
  let top = at.left
  for (const box of column) {
    if (box.bottom <= stage.height - at.bottom) top = Math.max(top, box.bottom + LEGEND_GAP)
  }
  return { width, height: Math.max(LEGEND_LINE, Math.floor(stage.height - bottom - top)), bottom: Math.ceil(bottom) }
}
