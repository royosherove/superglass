import { sankeyLaid } from '../../geometry/sankeyLaid'
import { sankeyOrder } from '../../geometry/sankeyOrder'
import { asPlainConnector, readSankeys, SANKEY_USUAL } from '../../model/sankey'
import type { Band } from '../../model/sankey'
import { SANKEY_STYLES, SANKEY_THEMES, sankeyStyleDrawn, sankeyThemeDrawn } from '../../model/sankeyStyle'
import type { SankeyStyleWord, SankeyThemeWord } from '../../model/sankeyStyle'
import { writeSankeyTable } from '../../model/sankeyTable'
import type { ArchDocument, ID, Sankey } from '../../model/types'
import { bandSaysBend, straightenBands } from '../../scene/handles/bandBow'
import { useDoc } from '../../store/docStore'
import type { SankeyLook } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { barsHaveSheet, hasSheet } from '../../ui/sankeySheet/rows'
import { optionsCanOpen } from '../../ui/shapeOptions/commands'
import { openShapeOptions, subjectOf } from '../../ui/shapeOptions/store'
import type { Subject } from '../../ui/shapeOptions/store'
import type { TabId } from '../../ui/shapeOptions/tabs'
import { ONE_CONNECTOR_AT_A_TIME } from '../../ui/shapeOptions/words'
import { currentDoc, keyHint, toast } from '../context'
import type { CommandDef } from '../meta'
import {
  AMOUNTS_HINT,
  AMOUNTS_KEYWORDS,
  AMOUNTS_TITLE,
  BACK_ALREADY,
  BACK_HINT,
  BACK_KEYWORDS,
  BACK_TITLE,
  BARS_OF_SEVERAL,
  COLOUR_NAMES,
  COLOURS_KEYWORDS,
  coloursReplaced,
  coloursTitle,
  copiedAsTable,
  COPY_REFUSED,
  COPY_TABLE_HINT,
  COPY_TABLE_KEYWORDS,
  COPY_TABLE_TITLE,
  NO_BAND_BENT,
  NO_BAND_PICKED,
  NO_ONE_BAND_PICKED,
  NO_RING,
  NO_SANKEY_PICKED,
  NOT_A_BAR,
  PLACE_FIRST,
  PLAIN_KEYWORDS,
  PLAIN_TITLE,
  SELECT_WHOLE,
  SELECT_WHOLE_KEYWORDS,
  STEPS_HINT,
  STEPS_KEYWORDS,
  STEPS_TITLE,
  STRAIGHTEN_KEYWORDS,
  STRAIGHTEN_TITLE,
  STYLE_KEYWORDS,
  STYLE_NAMES,
  styleTitle,
  TIDY_HINT,
  TIDY_KEYWORDS,
  TIDY_NOTHING,
  TIDY_TITLE,
} from './sankeyWords'

/**
 * What a person changes of the Sankeys they picked, from the menu of a bar or of a band and from the list of
 * commands: the style, the colours, and whether the columns step down in the 3D view. A pick changes every
 * picked Sankey whole, in one undo step; a tick stands only where all of them agree. And the rest of what the
 * menu offers: the order of the bars tidied, the amounts copied as a table, the whole Sankey selected, a band
 * made a plain connector, which band of a ring goes back, a bent band made straight (the keys of its dot in
 * hand are in sankeyBendKeys.ts), and the amounts opened in the options.
 */

/** The Sankeys that the picked shapes are bars of and the picked connectors are bands of, each once, in the order made. */
export function pickedSankeys(): Sankey[] {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length + edgeIds.length === 0) return []
  const doc = currentDoc()
  const { sankeys, sankeyOfBar, sankeyOf, isBand } = readSankeys(doc)
  const found = new Set<Sankey | undefined>(nodeIds.map(sankeyOfBar))
  for (const id of edgeIds) {
    const edge = doc.edges[id]
    if (edge && isBand(edge)) found.add(sankeyOf(edge.sankey))
  }
  return sankeys.filter((sankey) => found.has(sankey))
}

const whyNot = (): string | undefined => (pickedSankeys().length > 0 ? undefined : NO_SANKEY_PICKED)

/** What every command of a Sankey shares: it answers while a bar or a band is picked, and says so while none is. */
const OF_PICKED = { group: 'Style', enabled: () => whyNot() === undefined, meta: { unavailable: whyNot } } as const

/** Gives a look to these Sankeys in one step, and answers how many colours of a person's own it replaced. */
function give(sankeys: readonly Sankey[], look: SankeyLook): number {
  return useDoc.getState().setSankeyLook(sankeys.map((sankey) => sankey.id), look)
}

/* ------------------------------------------------------------------ the two words of a look: style and colours */

/** The two words of the look of a Sankey as its record names them. */
type LookWord = 'style' | 'theme'

/** A word as a person chooses it: the word in the file, its name, and the command that gives it to the picked Sankeys. */
export interface LookChoice<Word extends string> {
  word: Word
  name: string
  id: string
}
export type StyleChoice = LookChoice<SankeyStyleWord>
export type ColoursChoice = LookChoice<SankeyThemeWord>

/** The words of a table of the model that this build offers, in its order: a word that is not built has no command and no row. */
function choices<Word extends string>(table: ReadonlyMap<Word, { built: boolean }>, names: Readonly<Record<Word, string>>, door: string): LookChoice<Word>[] {
  return [...table].filter(([, one]) => one.built).map(([word]) => ({ word, name: names[word], id: `sankey.${door}.${word}` }))
}

export const SANKEY_STYLE_CHOICES: readonly StyleChoice[] = choices(SANKEY_STYLES, STYLE_NAMES, 'style')
export const SANKEY_COLOURS_CHOICES: readonly ColoursChoice[] = choices(SANKEY_THEMES, COLOUR_NAMES, 'colours')

/** The word of a Sankey: a record that leaves it out says the usual one. */
const said = (key: LookWord) => (sankey: Sankey): string => sankey[key] ?? SANKEY_USUAL[key]

/** A word of the picked Sankeys that this build does not draw: a newer version wrote it. */
export interface UndrawnWord {
  word: string
  /** Whether every picked Sankey says it. */
  all: boolean
  /** The name of what is drawn in its place. */
  drawnAs: string
}

/** The words of the picked Sankeys that this build does not draw, each once. */
function undrawn<Word extends string>(key: LookWord, drawn: (word: unknown) => Word, names: Readonly<Record<Word, string>>): UndrawnWord[] {
  const words = pickedSankeys().map(said(key))
  return [...new Set(words.filter((word) => drawn(word) !== word))].map((word) => ({ word, all: words.every((one) => one === word), drawnAs: names[drawn(word)] }))
}

export const undrawnStyles = (): UndrawnWord[] => undrawn('style', sankeyStyleDrawn, STYLE_NAMES)
export const undrawnColours = (): UndrawnWord[] => undrawn('theme', sankeyThemeDrawn, COLOUR_NAMES)

/** The command of a choice: ticked where every picked Sankey says its word; a pick gives the word to all of them. */
const choiceCommand = (key: LookWord, { word, id }: LookChoice<string>, title: string, keywords: string, run: (picked: Sankey[]) => void): CommandDef => ({
  ...OF_PICKED,
  id,
  title,
  keywords,
  checked: () => {
    const picked = pickedSankeys()
    return picked.length > 0 && picked.every((sankey) => said(key)(sankey) === word)
  },
  run: () => run(pickedSankeys()),
})

const styleCommand = (choice: StyleChoice): CommandDef => choiceCommand('style', choice, styleTitle(choice.name), STYLE_KEYWORDS, (picked) => void give(picked, { style: choice.word }))

/** The word that the file says for the colours finds their commands too; no sentence says it. */
const COLOURS_FOUND_BY = `theme ${COLOURS_KEYWORDS}`

/** Colours that replaced colours of a person's own say so once, with the way back. */
const coloursCommand = (choice: ColoursChoice): CommandDef =>
  choiceCommand('theme', choice, coloursTitle(choice.name), COLOURS_FOUND_BY, (picked) => {
    const own = give(picked, { theme: choice.word })
    if (own > 0) toast(coloursReplaced(choice.name, own, keyHint('edit.undo')))
  })

/* ------------------------------------------------------------------ steps down in 3D */

export const SANKEY_STEPS = 'sankey.steps'

const stepsDown = (sankey: Sankey): boolean => (sankey.fall ?? 0) > 0

/**
 * Steps the picked Sankeys that lie flat down by the usual fall of a new Sankey; one that steps down by a
 * number of its own keeps it. Where all of them step down, lays them flat.
 */
function turnSteps(): void {
  const picked = pickedSankeys()
  const flat = picked.filter((sankey) => !stepsDown(sankey))
  if (flat.length > 0) give(flat, { fall: SANKEY_USUAL.fall })
  else give(picked, { fall: 0 })
}

/* ------------------------------------------------------------------ the order of the bars */

export const SANKEY_TIDY = 'sankey.tidy'

/** How far a bar stands across the flow from where the layout lays it, as the record of its Sankey says: nought where the record says that its place is not followed. */
const byHand = (sankey: Sankey, bar: ID): number => (sankey.hand && Object.hasOwn(sankey.hand, bar) && sankey.hand[bar].followed !== false ? (sankey.hand[bar].z ?? 0) : 0)

/** Where each bar of a Sankey stands across the flow once it is tidied; nothing where the search finds no order in which fewer bands cross. */
function tidied(doc: ArchDocument, sankey: Sankey): Map<ID, number> {
  const laid = sankeyLaid(doc, sankey.id)
  const stands = new Map<ID, number>()
  if (!laid) return stands
  const { bars, bands } = laid.layout
  // The order of a column is where its bars stand, a bar by hand read without its own step unless the record says that its place is not followed; of two that stand at one place the one made first.
  const where = new Map(laid.bars.map((bar) => [bar.id, bar.position.z - byHand(sankey, bar.id)]))
  const columns: ID[][] = Array.from({ length: Math.max(0, ...[...bars.values()].map((place) => place.column + 1)) }, () => [])
  for (const bar of laid.bars) columns[bars.get(bar.id)!.column].push(bar.id)
  for (const column of columns) column.sort((one, other) => where.get(one)! - where.get(other)!)
  const order = sankeyOrder(
    columns,
    laid.bands.map((band) => ({ from: band.source.nodeId, to: band.target.nodeId, value: band.value, ...(bands.get(band.id)?.back && { back: true as const }) })),
  )
  if (order.every((column, at) => column.every((bar, place) => bar === columns[at][place]))) return stands
  order.forEach((column, at) => {
    // The places of the column, from the top, each below the one before it: the settle step stacks the bars in that order.
    let last = -Infinity
    columns[at].forEach((stood, place) => {
      last = Math.max(where.get(stood)!, last + 1)
      stands.set(column[place], last + byHand(sankey, column[place]))
    })
  })
  return stands
}

/** Tidies the order of every picked Sankey in one step; where none has an order to gain, says so and makes no step. */
function tidy(): void {
  const doc = currentDoc()
  const stands = new Map(pickedSankeys().flatMap((sankey) => [...tidied(doc, sankey)]))
  if (stands.size === 0) {
    toast(TIDY_NOTHING)
    return
  }
  useDoc.getState().apply((draft) => {
    for (const [bar, z] of stands) draft.nodes[bar].position.z = z
  })
}

/* ------------------------------------------------------------------ the amounts as a table, and the whole Sankey */

export const SANKEY_COPY_TABLE = 'sankey.copyTable'
export const SANKEY_SELECT_WHOLE = 'sankey.selectWhole'

/** The picked Sankeys as rows for a sheet: a band a row in the order made, the bars by their names, an amount with the unit of its Sankey. */
function pickedAsTable(): { text: string; rows: number } {
  const doc = currentDoc()
  const { bandsOf } = readSankeys(doc)
  const tables = pickedSankeys().map((sankey) => ({
    unit: sankey.unit,
    rows: bandsOf(sankey.id).map((band) => ({ from: doc.nodes[band.source.nodeId].label, to: doc.nodes[band.target.nodeId].label, value: band.value })),
  }))
  return { text: tables.map(({ rows, unit }) => writeSankeyTable(rows, unit)).join('\n'), rows: tables.reduce((sum, { rows }) => sum + rows.length, 0) }
}

/** Writes the table to the clipboard: only here, when the person runs the command. */
async function copyAsTable(): Promise<void> {
  const { text, rows } = pickedAsTable()
  try {
    await navigator.clipboard.writeText(text)
    toast(copiedAsTable(rows))
  } catch {
    toast(COPY_REFUSED)
  }
}

function selectWhole(): void {
  const { barsOf, bandsOf } = readSankeys(currentDoc())
  const picked = pickedSankeys()
  useUI.getState().select({ nodeIds: picked.flatMap((sankey) => barsOf(sankey.id).map((bar) => bar.id)), edgeIds: picked.flatMap((sankey) => bandsOf(sankey.id).map((band) => band.id)) })
}

/* ------------------------------------------------------------------ one band: a plain connector, and the one that goes back */

export const SANKEY_PLAIN = 'sankey.plain'
export const SANKEY_BACK = 'sankey.back'

/** The picked connectors that are bands. */
function pickedBands(): Band[] {
  const doc = currentDoc()
  const { isBand } = readSankeys(doc)
  return useUI.getState().selection.edgeIds.flatMap((id) => {
    const edge = doc.edges[id]
    return edge && isBand(edge) ? [edge] : []
  })
}

const whyNotPlain = (): string | undefined => (pickedBands().length > 0 ? undefined : NO_BAND_PICKED)

/** The picked bands become connectors in one step: each keeps the width that its line had, and a Sankey that keeps no band goes. */
function makePlain(): void {
  const bands = pickedBands()
  useDoc.getState().apply((draft) => {
    for (const band of bands) draft.edges[band.id] = asPlainConnector(band)
  })
}

/** The one picked band, where nothing else of a connector is picked with it. */
function onePickedBand(): Band | undefined {
  const bands = pickedBands()
  return bands.length === 1 && useUI.getState().selection.edgeIds.length === 1 ? bands[0] : undefined
}

/** Whether the bands of a Sankey lead from one bar to another, this band left out. */
function leads(bands: readonly Band[], without: Band): (from: ID, to: ID) => boolean {
  return (from, to) => {
    const seen = new Set([from])
    for (const at of seen) {
      if (at === to) return true
      for (const band of bands) if (band !== without && band.source.nodeId === at) seen.add(band.target.nodeId)
    }
    return false
  }
}

/** What the row of the one picked band has to say: whether the band goes back now, and why it cannot be sent back. */
function backOf(): { goesBack: boolean; whyNot?: string } {
  const band = onePickedBand()
  if (!band) return { goesBack: false, whyNot: NO_ONE_BAND_PICKED }
  const doc = currentDoc()
  if (sankeyLaid(doc, band.sankey)?.layout.bands.get(band.id)?.back) return { goesBack: true, whyNot: BACK_ALREADY }
  const closesRing = leads(readSankeys(doc).bandsOf(band.sankey), band)(band.target.nodeId, band.source.nodeId)
  return { goesBack: false, ...(!closesRing && { whyNot: NO_RING }) }
}

/**
 * Sends the one picked band back, in one step. A band that went back in a ring of the picked one goes forward
 * again: the picked band stands in its place, and the layout takes a return of its own for a ring that is left.
 */
function sendBack(): void {
  const band = onePickedBand()
  if (!band || backOf().whyNot !== undefined) return
  const doc = currentDoc()
  const bands = readSankeys(doc).bandsOf(band.sankey)
  const went = sankeyLaid(doc, band.sankey)?.layout.bands
  const lead = leads(bands, band)
  const forward = bands.filter((other) => other !== band && (other.back || went?.get(other.id)?.back) && lead(band.target.nodeId, other.source.nodeId) && lead(other.target.nodeId, band.source.nodeId))
  useDoc.getState().apply((draft) => {
    draft.edges[band.id].back = true
    for (const other of forward) delete draft.edges[other.id].back
  })
}

/* ------------------------------------------------------------------ a bent band made straight */

export const SANKEY_STRAIGHTEN = 'sankey.bend.straighten'

/** The picked bands whose connectors say a bend, drawn or not. */
function pickedBentBands(): Band[] {
  const doc = currentDoc()
  return pickedBands().filter((band) => bandSaysBend(doc, band.id))
}

function whyNotStraighten(): string | undefined {
  if (pickedBands().length === 0) return NO_BAND_PICKED
  return pickedBentBands().length > 0 ? undefined : NO_BAND_BENT
}

/* ------------------------------------------------------------------ the amounts, in the options */

export const SANKEY_AMOUNTS = 'sankey.amounts'

/** The tab of the options that holds the amounts of a bar or of a band. */
const AMOUNTS_TAB: TabId = 'amounts'

/** Whether the options of a subject have that tab: what the lists of their parts ask. */
function hasAmounts(doc: ArchDocument, { of, ids }: Subject): boolean {
  return of === 'shapes' ? barsHaveSheet(doc, ids) : hasSheet(doc, { of: 'band', id: ids[0] })
}

/**
 * Why the amounts do not open; undefined where they do: the options of the selection have the tab, and
 * "Options…" can run. Else: nothing of a Sankey is picked; several connectors are picked and no shape; the
 * picked bars are of several Sankeys; a picked shape is no bar.
 */
function whyNotAmounts(): string | undefined {
  const doc = currentDoc()
  const subject = subjectOf(useUI.getState().selection)
  if (subject && hasAmounts(doc, subject)) return optionsCanOpen() ? undefined : PLACE_FIRST
  if (pickedSankeys().length === 0) return NO_SANKEY_PICKED
  if (!subject) return ONE_CONNECTOR_AT_A_TIME
  const { sankeyOfBar } = readSankeys(doc)
  return subject.ids.every((id) => sankeyOfBar(id) !== undefined) ? BARS_OF_SEVERAL : NOT_A_BAR
}

function openAmounts(): void {
  if (whyNotAmounts() === undefined) openShapeOptions({ tab: AMOUNTS_TAB })
}

/** The commands of a picked Sankey, for the app's list (`commandDefs`). */
export function sankeyCommands(): CommandDef[] {
  return [
    ...SANKEY_STYLE_CHOICES.map(styleCommand),
    ...SANKEY_COLOURS_CHOICES.map(coloursCommand),
    {
      ...OF_PICKED,
      id: SANKEY_STEPS,
      title: STEPS_TITLE,
      keywords: STEPS_KEYWORDS,
      checked: () => {
        const picked = pickedSankeys()
        return picked.length > 0 && picked.every(stepsDown)
      },
      run: turnSteps,
      meta: { ...OF_PICKED.meta, hint: STEPS_HINT },
    },
    { ...OF_PICKED, id: SANKEY_TIDY, title: TIDY_TITLE, keywords: TIDY_KEYWORDS, run: tidy, meta: { ...OF_PICKED.meta, hint: TIDY_HINT } },
    { ...OF_PICKED, id: SANKEY_COPY_TABLE, title: COPY_TABLE_TITLE, keywords: COPY_TABLE_KEYWORDS, run: copyAsTable, meta: { ...OF_PICKED.meta, hint: COPY_TABLE_HINT } },
    { ...OF_PICKED, id: SANKEY_SELECT_WHOLE, title: SELECT_WHOLE, keywords: SELECT_WHOLE_KEYWORDS, run: selectWhole },
    {
      group: OF_PICKED.group,
      id: SANKEY_AMOUNTS,
      title: AMOUNTS_TITLE,
      keywords: AMOUNTS_KEYWORDS,
      enabled: () => whyNotAmounts() === undefined,
      run: openAmounts,
      meta: { unavailable: whyNotAmounts, hint: AMOUNTS_HINT },
    },
    { group: OF_PICKED.group, id: SANKEY_PLAIN, title: PLAIN_TITLE, keywords: PLAIN_KEYWORDS, enabled: () => whyNotPlain() === undefined, run: makePlain, meta: { unavailable: whyNotPlain } },
    {
      group: OF_PICKED.group,
      id: SANKEY_BACK,
      title: BACK_TITLE,
      keywords: BACK_KEYWORDS,
      checked: () => backOf().goesBack,
      enabled: () => backOf().whyNot === undefined,
      run: sendBack,
      meta: { unavailable: () => backOf().whyNot, hint: BACK_HINT },
    },
    {
      group: OF_PICKED.group,
      id: SANKEY_STRAIGHTEN,
      title: STRAIGHTEN_TITLE,
      keywords: STRAIGHTEN_KEYWORDS,
      enabled: () => whyNotStraighten() === undefined,
      run: () => straightenBands(pickedBentBands().map((band) => band.id)),
      meta: { unavailable: whyNotStraighten },
    },
  ]
}
