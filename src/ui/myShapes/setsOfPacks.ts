import { isOutsideSet, registerShapeTheme, shapeThemes, subscribeShapeThemes } from '../../art/registry'
import type { ShapeTheme, ShapeThemeMaker } from '../../art/registry'
import { EXTENSION_LIMITS } from '../../extend/format'
import { makerOf } from '../../extend/icons/handOver'
import { known, onKnownChanged, takenOut } from '../../extend/known'
import { askIconSet, PACKS_WITHIN } from '../../extend/packs/client'
import type { Pack, PackList } from '../../extend/packs/client'
import { packIconSet, packSetId, setFilesMost } from '../../extend/packs/packIconSet'
import { boundedTo } from '../../extend/packs/sentence'
import { ownSentenceShown, packNameOf } from './packs'

/**
 * The taker of the icon sets that the workspace's packs bring: makes each a set of the running app, so that
 * every chooser of icon sets lists it, and gives it back when its pack no longer brings it.
 *
 * A set is taken from the ROW of its pack in the list the server answered, never from a folder: where the row
 * says a set, the server is asked for the set's files as text, the text passes the one check of an icon set
 * again here (`packIconSet`), and what passed comes in through the one call every set comes through
 * (`registerShapeTheme`, src/art/registry.ts). Its id is the one its folder gives (`packSetId`). A row that no
 * longer says a set, a pack that left the list and a set that the server says went are given back, and a
 * drawing in that set keeps its ids while Icon tiles stand in.
 *
 * THE ROWS FROM OUTSIDE STAND IN ONE ORDER: the sets a person added, then the sets of packs by their folder. The
 * registry lays a set where it arrives, so the sets of packs are laid again, in the same tick, whenever a set
 * arrived out of that order.
 *
 * ONE ID, ONE SET. The shelf of extensions may come to hold the id of a pack's set as an icon set of its own.
 * The pack's set is given back the moment the shelf's list says so, before the shelf's own set is laid, and none
 * is taken while the shelf holds the id: an added set is never laid over the set of a pack, nor taken away with it.
 */

/** A set of a pack as it stands in the registry, with what lays it again. */
interface TakenSet {
  /** The mark of its pack when its files were asked for. */
  mark: string
  theme: ShapeTheme
  pictures: Readonly<Record<string, string>>
  maker: ShapeThemeMaker | undefined
  giveBack: () => void
}

/** The sets that are taken, by the folder of their pack. */
const taken = new Map<string, TakenSet>()

/**
 * The row of a pack's set: the pack's name, as many characters of it as a chooser shows of a set's name, and the
 * pack's folder beside it: "Harbor (pack harbor)". A folder is lower-case letters, digits and hyphens, so the row
 * of a pack is told from the row of a set that ships whatever letters its name is written in, and two packs of
 * one name are told apart.
 */
function themeOf(pack: Pack, id: string): ShapeTheme {
  return { id, name: `${boundedTo(packNameOf(pack), EXTENSION_LIMITS.name)} (pack ${pack.id})`, description: ownSentenceShown(pack.about) }
}

/** Whether the shelf of extensions holds this id as an icon set: added, switched off, offered or taken out. */
function shelfHolds(id: string): boolean {
  return known().some((entry) => entry.id === id && entry.extension?.kind === 'icons') || takenOut().some((entry) => entry.id === id && entry.kind === 'icons')
}

function giveBack(folder: string): void {
  taken.get(folder)?.giveBack()
  taken.delete(folder)
}

/** Lays a set and keeps it. The registry tells of the set before it is kept here, so whoever lays one looks at the order afterwards (`keepOrder`). */
function lay(folder: string, set: Omit<TakenSet, 'giveBack'>): void {
  taken.set(folder, { ...set, giveBack: registerShapeTheme(set.theme, set.pictures, set.maker) })
}

const byFolder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Whether the rows from outside stand in their order: every set of a pack after every other, and the packs' by folder. */
function inOrder(): boolean {
  const mine = new Map([...taken].map(([folder, set]) => [set.theme.id, folder]))
  const outside = shapeThemes().filter((theme) => isOutsideSet(theme.id))
  const folders = outside.slice(outside.length - mine.size).map((theme) => mine.get(theme.id))
  return folders.every((folder, at) => folder !== undefined && (at === 0 || byFolder(folders[at - 1] as string, folder) < 0))
}

/** While sets are being laid the order is not looked at: it is once they all stand. */
let layingSets = false

function whileLaying(work: () => void): void {
  const was = layingSets
  layingSets = true
  try {
    work()
  } finally {
    layingSets = was
  }
}

/** Lays the sets of packs again by folder where a set arrived out of the one order. Whoever draws hears of it in this tick. */
function keepOrder(): void {
  if (layingSets || inOrder()) return
  whileLaying(() => {
    const sets = [...taken].sort(([a], [b]) => byFolder(a, b))
    for (const [folder] of sets) giveBack(folder)
    for (const [folder, set] of sets) lay(folder, set)
  })
}

/** Gives back each set whose id the shelf has come to hold. */
function yieldToShelf(): void {
  for (const [folder, set] of [...taken]) if (shelfHolds(set.theme.id)) giveBack(folder)
}

let listens: Array<() => void> | null = null

/** From the first laying on, the news of the registry and of the shelf are heard. */
function listen(): void {
  listens ??= [subscribeShapeThemes(keepOrder), onKnownChanged(yieldToShelf)]
}

/** The set of one listed pack: taken, taken anew, kept or given back. */
async function layOne(pack: Pack): Promise<void> {
  const id = pack.iconSet === undefined ? null : packSetId(pack.id)
  if (id === null || shelfHolds(id)) {
    giveBack(pack.id)
    return
  }
  const theme = themeOf(pack, id)
  const was = taken.get(pack.id)
  if (was && was.mark === pack.mark && was.theme.name === theme.name && was.theme.description === theme.description) return
  const files = await askIconSet(pack.id, setFilesMost(), PACKS_WITHIN)
  // No answer: the set stays as it was taken, and the next look asks again.
  if (files === null) return
  const content = files === 'none' ? null : packIconSet(files).content
  // A set that changed is given back and taken in, in one tick; one that went, or that does not pass here, is given back.
  giveBack(pack.id)
  // The shelf may have come to hold the id while the files were on their way.
  if (content === null || shelfHolds(id)) return
  whileLaying(() => lay(pack.id, { mark: pack.mark, theme, pictures: content.pictures, maker: makerOf(content) }))
  keepOrder()
}

/** The laying that runs, or the last that ran: the next one waits for it. */
let laying: Promise<void> = Promise.resolve()

async function layAll(list: PackList): Promise<void> {
  listen()
  const listed = new Set(list.packs.map((pack) => pack.id))
  for (const folder of [...taken.keys()]) if (!listed.has(folder)) giveBack(folder)
  for (const pack of list.packs) await layOne(pack)
}

/**
 * Brings the icon sets of packs in line with a list the server answered. A pack whose mark did not move keeps the
 * set that was taken of it and is not asked again; one that the server did not answer for keeps what it had. One
 * laying at a time: one that begins while another runs waits for it.
 */
export function laySetsOfPacks(list: PackList): Promise<void> {
  const mine = laying.then(() => layAll(list))
  // A laying that could not be made does not hold the next one.
  laying = mine.catch(() => undefined)
  return mine
}

/** For tests: every set of a pack is given back and nothing is heard any more. */
export function forgetSetsOfPacks(): void {
  for (const folder of [...taken.keys()]) giveBack(folder)
  for (const stop of listens ?? []) stop()
  listens = null
  laying = Promise.resolve()
}
