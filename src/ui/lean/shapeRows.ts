import { pointerOnStage } from '../../commands/context'
import { shapeOnItsWay } from '../../commands/defs/packs'
import { withCfnTypes } from '../../commands/palette/cfnTypeRows'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem, PaletteRow } from '../../commands/palette/model'
import { whatRowIs } from '../../commands/palette/order'
import { PICK_ON_ITS_OWN_CHORD, runRow, shapeOfRow } from '../../commands/palette/pickLands'
import type { Chosen } from '../../commands/palette/pickLands'
import { isArmed, shapeAPickJoins, shapeJoinedByPicking } from '../../commands/place'
import { formatChord, keyWord, runCommand } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { landsConnected, landsInTheMiddle, landsWhereThePointerIs, layerTakesNone } from '../../factory/words/leanLines'
import { CONCEPT_GROUPS, conceptById, CONCEPTS } from '../../model/defaults'
import type { Layer, NodeItem } from '../../model/types'
import { staysArmed } from '../../scene/interaction/armed'
import { nameOf } from '../../scene/stage/sheets/layerCut'
import type { ShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { AWS_SECTION, awsForLibrary, awsListed, isAwsOnly, searchAws } from '../rail/aws'
import { followPress, handNow, putBack } from '../rail/carry'
import type { Hand, PressStart } from '../rail/carry'
import { BASIC_SHAPES, basicEntries, GENERAL_GROUPS } from '../rail/families'
import { lastUsed, lastUsedByPack } from '../rail/lastUsed'
import { groupedEntries, groupsOf, libraryEntries, RECENT_SECTION, recentEntries } from '../rail/library'
import type { LibraryEntry } from '../rail/library'
import { cloudMakerPacks, isGeneralPack, packGroups } from '../rail/packGroups'
import { RECENT_LIMIT } from '../rail/recent'
import { helpWords } from '../toolHelp/words'
import type { HelpWords } from '../toolHelp/words'
import { shapeName } from '../wrap/words'

/*
 * THE ROWS OF THE LIST OF SHAPES of the simple UI (UI-v2), which “Shape…” opens (./ShapeList.tsx), and what a
 * press on one does. With nothing typed they are one pack or one family of the library at a time (the file's
 * second half).
 * With letters typed the rows are the kinds of shape that the list of commands gives for
 * those letters, in that list's own order, made by that list's own functions: a word that the house teaches
 * that list leads here the same day, and this folder writes no rule of the order and no table of names. A row
 * lands as a pick of that list lands, and then by the house's own drop, so that one press puts the shape on
 * the drawing; with that list's own key held, Return lands it on its own though a shape is selected. A row
 * that is carried off the list goes the road of a tile carried off the rail: the stage drops it where the
 * press ends.
 */

/** The house's commands that end a press on a row: Enter's drop of the shape in the hand, and the tool that empties the hand. */
const DROP_THE_SHAPE_IN_HAND = 'edit.drop'
const SELECT = 'tool.select'

/** True for a row of the list of commands that puts a kind of shape in the hand: a shape of the catalogue, an outline, a service of AWS. */
const isKind = (row: PaletteRow): row is PaletteItem => row.type === 'command' && whatRowIs(row.command.id).kind !== 'command'

/**
 * The kinds of shape for what was typed, the best first: the rows of the page's list of commands (its own rows,
 * then the types of AWS CloudFormation where it lays them), in their order, less every row that is no kind.
 * None while nothing is typed. Each is told from every other by its command's id.
 */
export function typedKinds(commands: readonly Command[], typed: string): PaletteItem[] {
  return typed.trim() === '' ? [] : withCfnTypes(paletteRows(commands, typed), typed).filter(isKind)
}

/**
 * The family a row's kind stands under, said at the row's end: for an outline the one name of the basic shapes;
 * for a row that the list of commands lays under a name of its own (a type of AWS CloudFormation), that name;
 * for a service of AWS the name of AWS's door; else the kind's own group of the library.
 */
export function familyOf(row: PaletteItem): string {
  const { concept } = whatRowIs(row.command.id)
  if (concept === undefined) return BASIC_SHAPES
  if (row.groupName !== row.command.group) return row.groupName
  return isAwsOnly(concept) ? AWS_SECTION : (conceptById(concept)?.group ?? row.groupName)
}

/**
 * The shape that a press on this row would connect the new one from: the one selected shape, where the list of
 * commands' pick of that kind would join it. With no row, the shape that a pick joins at all. Null where the
 * kind lands by itself.
 */
export function joinedBy(row: PaletteItem | undefined): NodeItem | null {
  if (!row) return shapeAPickJoins()
  const shape = shapeOfRow(row.command.id)
  return shape && shapeJoinedByPicking(shape)
}

/** The line under the field, said before the press: where the kind will land, with the key that lands it on its own, as the house says that chord, while a press would connect it; or why the layer in hand takes none. A kind that joins nothing lands under a pointer that rests on the drawing, as the drop itself asks it, and else in the middle of what is in sight. */
export function landsSays(layer: Layer | undefined, from: NodeItem | null): string {
  if (layer && !layer.visible) return layerTakesNone(nameOf(layer.name), 'hidden')
  if (layer?.locked) return layerTakesNone(nameOf(layer.name), 'locked')
  if (from) return landsConnected(shapeName(from), formatChord(PICK_ON_ITS_OWN_CHORD), keyWord('Enter'))
  return pointerOnStage() ? landsWhereThePointerIs(keyWord('Enter')) : landsInTheMiddle(keyWord('Enter'))
}

/** What is still in the hand lands in the middle of what is in sight; where the layer in hand took no shape, the hand is emptied. */
function putDown(): void {
  if (isArmed()) runCommand(DROP_THE_SHAPE_IN_HAND)
  if (isArmed()) runCommand(SELECT)
}

/**
 * A press on a row, or Return on the lit one: the kind is picked as the list of commands picks it, which lands
 * it at the right of the one selected shape, connected from it, in one step of Undo; a kind that joined nothing
 * is then dropped by Enter's own command. With the connection taken off (`chosen`) the pick joins nothing,
 * and in AI factory lets go of the selected shape, so that the same drop lands the kind on its own. Nothing
 * stays in the hand. A copied pack's shape that reads its picture first lands when it has come. A row that
 * cannot run does nothing.
 */
export function landKind(row: PaletteItem, chosen: Chosen = { connected: true }): void {
  if (!row.enabled) return
  runRow(row, chosen)
  const onItsWay = shapeOnItsWay(row.command.id)
  if (onItsWay) void onItsWay.then((inHand) => inHand && putDown())
  else putDown()
}

/**
 * Shift held at a press on a row: the kind goes into the hand by the row's own command, which is the command a
 * tile of the rail runs, and nothing lands. The stage keeps in the hand what a press with Shift put there, and
 * drops one at every press on the drawing until Esc. A row that cannot run does nothing.
 */
export function takeInHand(row: PaletteItem): void {
  if (row.enabled) runCommand(row.command.id)
}

/**
 * A ROW CARRIED ONTO THE DRAWING goes the road of a tile carried off the rail (../rail/carry.ts), and no second
 * one. The press that went down on the row is followed: once it has left the list, whose box `press` hands,
 * with its button held, `close` closes the list and the row's kind is in the hand; the stage draws it under the
 * pointer and drops it where the press ends, joined to nothing though a shape is selected. A press that ends
 * off the drawing dropped nothing: the hand is put back as it was before the row was taken. Only a kind that
 * stays in the hand drop after drop (Shift was held at the press: the stage's rule) is left there. A press that
 * ends inside the list carried nothing, and a row that cannot run is not carried.
 */
export function carryOffTheList(press: PressStart, row: PaletteItem, close: () => void): void {
  let before: Hand | null = null
  followPress(
    press,
    () => {
      if (!row.enabled) return false
      before = handNow()
      close()
      takeInHand(row)
      return true
    },
    {
      ended: (how) => {
        const { placing } = useUI.getState()
        if (how === 'up' && before && !staysArmed(placing)) putBack(before, placing)
      },
    },
  )
}

/*
 * WITH NOTHING TYPED the list shows the library's names: its packs where this browser groups shapes by pack,
 * its families where it groups them by category, and last, either way, the packs of cloud makers' services, as
 * the Library's index ends. The names stand at its left, each with its count of kinds,
 * and one name's kinds at its right. The names, their order, their kinds and what was used before are the
 * library's own answers (../rail/library.ts, packGroups.ts, families.ts, recent.ts, lastUsed.ts): asked here,
 * written nowhere. A kind's row is the row by which the list of commands adds that kind.
 */

/** A name of the list, a family of the library or one of its packs: the name as the library says it, and its kinds in the library's order. */
export interface Family {
  name: string
  kinds: LibraryEntry[]
}

/** The catalogue's families in the list's order: the factory's own; on a plain diagram the two general sets lead. */
function catalogueOrder(plain: boolean): readonly string[] {
  return plain ? [...GENERAL_GROUPS, ...CONCEPT_GROUPS.filter((group) => !GENERAL_GROUPS.includes(group))] : CONCEPT_GROUPS
}

/**
 * Every family of the library with its kinds, as the shape theme `themeId` draws them: the catalogue's groups in
 * the factory's order and the basic shapes after them; on a plain diagram the basic shapes first, then the two
 * general sets, then the factory's.
 */
export function familiesOf(plain: boolean, themeId: string): Family[] {
  const entries = libraryEntries(CONCEPTS, catalogueOrder(plain), themeId)
  const catalogue = groupsOf(entries).map((name) => ({ name, kinds: entries.filter((entry) => entry.group === name) }))
  return withBasicShapes(catalogue, plain)
}

/** The catalogue's names with the basic shapes: after them, and on a plain diagram before them. */
function withBasicShapes(catalogue: readonly Family[], plain: boolean): Family[] {
  const basic = { name: BASIC_SHAPES, kinds: basicEntries() }
  return plain ? [basic, ...catalogue] : [...catalogue, basic]
}

/**
 * Every pack of the library with its kinds, as the shape theme `themeId` draws them: the packs in the library's
 * order, from A to Z, and the basic shapes after them; on a plain diagram the basic shapes first, then the two
 * general packs, then the others.
 */
function packsOf(plain: boolean, themeId: string): Family[] {
  const packs = packGroups()
  const general = GENERAL_GROUPS.flatMap((name) => packs.filter((pack) => pack.group === name))
  const inOrder = plain ? [...general, ...packs.filter((pack) => !isGeneralPack(pack.group))] : packs
  const entries = new Map(groupedEntries(inOrder, themeId).map((entry) => [entry.id, entry]))
  const catalogue = inOrder.map((pack) => ({ name: pack.group, kinds: pack.concepts.flatMap((concept) => entries.get(concept.id) ?? []) }))
  return withBasicShapes(catalogue, plain)
}

/**
 * `names` with the packs of cloud makers' services last (the Library's own answer of which they are): every kind
 * of such a pack leaves the name that it stood under, a name that is left with none goes, and each pack follows
 * under its whole name with its kinds in the pack's order.
 */
function makersLast(names: readonly Family[]): Family[] {
  const makers = cloudMakerPacks()
  const entries = new Map(names.flatMap((name) => name.kinds.map((kind) => [kind.id, kind] as const)))
  const theirs = new Set(makers.flatMap((pack) => pack.concepts.map((concept) => concept.id)))
  const others = names.map((name) => ({ ...name, kinds: name.kinds.filter((kind) => !theirs.has(kind.id)) })).filter((name) => name.kinds.length > 0)
  return [...others, ...makers.map((pack) => ({ name: pack.group, kinds: pack.concepts.flatMap((concept) => entries.get(concept.id) ?? []) }))]
}

/** The names of the list as this browser groups shapes: by pack the library's packs, by category its families; either way the packs of cloud makers end them. */
export function namesOf(grouping: ShapeGrouping, plain: boolean, themeId: string): Family[] {
  return makersLast(grouping === 'pack' ? packsOf(plain, themeId) : familiesOf(plain, themeId))
}

/**
 * The kind last used under each name of the list, as the rail's buttons show it. By category it is the
 * library's memory by family. By pack its memory by pack is laid over that one: a pack that it does not name
 * says what the family of its name remembers, and the basic shape last used is the family memory's.
 */
export function lastUsedUnder(grouping: ShapeGrouping): Readonly<Record<string, string>> {
  return grouping === 'pack' ? { ...lastUsed(), ...lastUsedByPack() } : lastUsed()
}

/**
 * What was used before, as one family more: the kinds of the catalogue used last in this tab, the newest first
 * (`recent`), then what the rail's buttons would show, the kind last used from each family and the basic shape
 * last used (`last`), in the families' order; each kind once, eight at the most. Null while nothing was used.
 */
export function usedBefore(families: readonly Family[], recent: readonly string[], last: Readonly<Record<string, string>>): Family | null {
  const inTab = recentEntries(
    families.filter((family) => family.name !== BASIC_SHAPES).flatMap((family) => family.kinds),
    recent,
  )
  // A kind is remembered under the name that the library files it under, its pack or its category: by category a cloud maker's kind stands under its pack's name.
  const onRail = families.flatMap((family) => family.kinds.filter((entry) => entry.id === last[entry.under ?? entry.group]))
  const kinds = [...new Set([...inTab, ...onRail])].slice(0, RECENT_LIMIT)
  return kinds.length === 0 ? null : { name: RECENT_SECTION, kinds }
}

/** The rows by which the list of commands adds a kind, by what each puts in the hand: a concept by its id, an outline by its kind. */
export interface KindRows {
  concepts: ReadonlyMap<string, PaletteItem>
  outlines: ReadonlyMap<string, PaletteItem>
}

/** Every such row of the list of commands as it stands with nothing typed. */
export function kindRows(commands: readonly Command[]): KindRows {
  const concepts = new Map<string, PaletteItem>()
  const outlines = new Map<string, PaletteItem>()
  for (const row of paletteRows(commands, '')) {
    if (!isKind(row)) continue
    const { concept, outline } = whatRowIs(row.command.id)
    if (concept !== undefined) concepts.set(concept, row)
    else if (outline !== undefined) outlines.set(outline, row)
  }
  return { concepts, outlines }
}

/** A family's rows: for each of its kinds, in the library's order, the row that adds it. */
export function familyRows(family: Family, rows: KindRows): PaletteItem[] {
  return family.kinds.flatMap((entry) => (entry.group === BASIC_SHAPES ? rows.outlines.get(entry.id) : rows.concepts.get(entry.id)) ?? [])
}

/**
 * The library's entry of the kind that a row adds, where the names hold one: what its small picture is drawn
 * from. A kind of the catalogue is found under its family's name or its pack's.
 */
export function entryOf(row: PaletteItem, families: readonly Family[]): LibraryEntry | undefined {
  const { concept, outline } = whatRowIs(row.command.id)
  const id = concept ?? outline
  return holderOf(id, concept === undefined, families)?.kinds.find((kind) => kind.id === id)
}

/** The name that holds a kind: an outline is looked for among the basic shapes, a kind of the catalogue under every other name. */
function holderOf(id: string | undefined, outline: boolean, names: readonly Family[]): Family | undefined {
  return names.find((one) => (one.name === BASIC_SHAPES) === outline && one.kinds.some((kind) => kind.id === id))
}

/**
 * Where the light begins as the list opens with nothing used before: the name whose kinds stand at the right,
 * and the place of the lit kind among them. It is the kind that leads by category, under whichever name holds
 * it: by category the first name's first kind; by pack the same kind in its pack, so that Return at once adds
 * what it adds by category while the names keep the library's order.
 */
export function lightBegins(names: readonly Family[], plain: boolean, themeId: string): { name: string; at: number } {
  const [first] = familiesOf(plain, themeId)
  const lead = first.kinds[0].id
  const holder = holderOf(lead, first.name === BASIC_SHAPES, names) ?? names[0]
  return { name: holder.name, at: Math.max(0, holder.kinds.findIndex((kind) => kind.id === lead)) }
}

/**
 * How many of AWS's services the door under the names holds: all of them with nothing typed, else what AWS's
 * own search finds for the letters. The search reads names and words alone, so it is asked of AWS's entries as
 * the classic shapes make them: made in a theme with pictures they would fetch AWS's later sets of pictures, and
 * typing into the list fetches nothing.
 */
export function awsCount(typed: string): number {
  return typed.trim() === '' ? awsListed().length : searchAws(awsForLibrary(), typed).entries.length
}

/** The strip under the rows, for the lit row: the kind's name, what it is and what it usually goes with, in the words of the help card of the rail's buttons. */
export function stripOf(row: PaletteItem): Pick<HelpWords, 'name' | 'is' | 'with'> {
  const { concept, outline } = whatRowIs(row.command.id)
  const kind = outline ?? conceptById(concept)?.kind
  const { name, is, with: goesWith } = kind === undefined ? { name: row.command.title, is: row.hint, with: undefined } : helpWords({ kind, concept })
  return { name, is, with: goesWith }
}
