import { isExtensionId } from '../extend/id'
import { signOf } from '../cornerMark/signs'
import type { ArchDocument, NodeItem } from '../model/types'
import {
  loadOfficialArt,
  OFFICIAL_ART_FAILED,
  officialArtReady as officialArtAskedFor,
  officialArtVersion,
  officialArtwork,
  officialArtworkAtHand,
  officialConceptIds,
  officialPictureOf,
  officialSetOf,
  officialText,
  subscribeOfficialArt,
} from './official/loader'
import type { LaterSet } from './official/loader'
import { parseArtwork } from './parse'
import type { Artwork } from './parse'
import { SHIPPED_SETS } from './shippedSets'
import { readLikeFrom, wearsPictureOf } from './wears'

/**
 * The artwork a shape is made of, and the shape themes that supply it.
 *
 * Built-in artwork lives in builtin/<theme>/iconSet/<concept id>.svg at the repository's root, where each theme
 * is a pack (see the README there). A shape refers to built-in artwork by an id of the form
 * "<theme>/<concept id>" (`node.art`), or carries its own (`node.artSvg`, for pictures people bring in).
 *
 * A theme need not have drawn every concept. For a concept that has a glyph (`ConceptSpec.glyph`), an id the
 * theme has no file for is answered all the same: with the `tiles` picture of that concept, else with a tile
 * made at run time (tile.ts). So a shape names its picture by id in its own theme, whoever drew it, and no
 * document carries a tile as text. A concept with no glyph has no such fall-back, and neither has the classic
 * theme (docs/design/ai-factory-spec.md, 7.2).
 *
 * A concept that no set has drawn yet (./wears.ts) is answered, where nothing above answers, with what its theme
 * answers for the concept it is most like: it wears that picture under its own id until its own is drawn.
 *
 * ONE exception to "a theme draws its concepts its own way": a concept that has an official picture (the icon
 * its maker publishes for it: today AWS's services, ./official) is drawn with that picture in every theme that
 * has pictures, whatever the theme's own folder holds. A product's mark is not restyled. The shape still names
 * its picture in its own theme ("<theme>/<concept id>"), the classic theme still has none, and the theme's own
 * file for such a concept, where there is one, is never shown. See `textOf`, and ./official/loader.ts for how
 * such a picture is handed out (with no body: a shape's fill colour does not repaint it) and when it arrives.
 *
 * A SET FROM OUTSIDE THE BUILD (an extension's: its id begins "x-", `isOutsideSet`) comes and goes while the app
 * runs, and a drawing that names it must never lose its look for that. So an art id of such a set is answered
 * WHETHER THE SET IS THERE OR NOT: with the official picture where the concept has one (as in every set, before
 * anything of the set's own); else with the set's own picture where it has drawn the concept; else with what
 * the set's grammar draws (a set may bring a maker for what it has not drawn: `registerShapeTheme`'s third
 * argument); else with the `tiles` picture of the concept; else with the tile made at run time, for a concept
 * that has a glyph. A file that names such a set is therefore read as it is written
 * (every shape an artwork shape, with its id and its own size) on a machine that does not have the set, and
 * shows the set's own pictures the moment the set is back. A set that is not there is still not OFFERED:
 * `isShapeTheme` and `shapeThemes()` know only what is registered. Every set whose id does not begin "x-" (the
 * shipped sets, a test's own) is answered exactly as before.
 *
 * A SET FROM OUTSIDE AT REST. A set that is given back while the app runs (switched off, taken out) is not drawn
 * from that moment, and what it said of each concept stays known here until it comes again: a shape that is
 * made meanwhile is as large and of the colour the set gives it (`lookArtwork`), so that it is whole in its set
 * the moment the set is back. A set the shelf holds and nobody draws (switched off, or offered, when the page
 * opens) is laid at rest the same way (`restShapeTheme`). Of a set that is neither there nor at rest nothing is
 * known (`isUnknownSet`).
 *
 * THE COLOURS A SET GAVE BEFORE. A shape holds its body colour in the document, so a set whose paper changed
 * leaves shapes behind that wear a former one. Whoever takes the set in says which those were
 * (`setFormerFills`), and `isFormerFill` tells such a colour from one a person chose.
 *
 * A SET ON ITS WAY. A page's sets from outside arrive after its first paint, and until then a drawing in one
 * shows what stands in. Whoever brings them says until when one may still come (`holdOutsideSets`), and an
 * export of such a drawing waits that long (`officialArtReady`): no picture is made with a stand-in for a set
 * that is a moment away.
 *
 * A PICTURE OF A PACK'S OWN. A pack that comes with the app may draw a shape itself: a picture beside the
 * shape's file (builtin/<pack>/shapes/<id>.svg). Such a picture is no set's: it goes by ONE id,
 * "<pack>/<shape id>", and is the shape's look in every theme, in a set that is not there and in the classic
 * theme (`conceptLook` of src/model/defaults.ts asks `packPictureId`), so a switch of theme leaves the shape as
 * it is. It is laid by whoever read the pack (`registerPackPictures`), and is none of `packArtIds`.
 *
 * Every set comes in through ONE call, `registerShapeTheme`: the shipped sets at the foot of this file's
 * state, a set that is added later the same way. It answers the function that takes the set back, and whoever
 * draws is told (`subscribeShapeThemes`, `shapeThemesVersion`).
 */

// A shipped set is a pack (docs/api.md, "Packs"): its pictures lie in iconSet/ and are read here; what its small
// file says of the set is read by ./shippedSets.ts.
const files = import.meta.glob('../../builtin/*/iconSet/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export interface ShapeTheme {
  id: string
  name: string
  description: string
}

/** The theme that has no artwork: every concept is its basic shape. */
export const CLASSIC_THEME = 'classic'

/**
 * What a set may bring for the concepts it has not drawn: the artwork text of a concept by its id, or nothing
 * for a concept it cannot draw (a zone, an id that is no concept). A set made from a grammar brings one
 * (./grammar.ts). It is asked each time the picture is looked up, with ids that come from files too, so it
 * answers the same text for the same concept every time and keeps nothing of an id that is no concept.
 */
export type ShapeThemeMaker = (conceptId: string) => string | null | undefined

/**
 * True for the id of a set from outside the build, whether the set is there or not: the id of an extension
 * ("x-", then lower-case letters, digits and hyphens, 32 characters at most: src/extend/id.ts). No built-in
 * set, and none a test brings, has such an id: "is this from outside" is read off the id alone, in the tab, on
 * the server and in a file from another machine.
 */
export function isOutsideSet(id: unknown): id is string {
  return isExtensionId(id)
}

const text = new Map<string, string>() // "<theme>/<concept>" → svg text
/** The pictures that packs draw their own shapes with: "<pack>/<shape id>" → svg text. */
const packPictures = new Map<string, string>()
/** The id that the picture of a pack's own goes by, by the id of its shape. */
const packPictureIds = new Map<string, string>()
/** Every shape theme, in menu order. The classic theme is there from the start and stays last. */
const themes: ShapeTheme[] = [{ id: CLASSIC_THEME, name: 'Classic shapes', description: 'Plain boxes, diamonds, clouds and cylinders.' }]
/** The maker a set brought for what it has not drawn, by the set's id. */
const makers = new Map<string, ShapeThemeMaker>()

/** A set from outside at rest (the head of this file): what it drew, its maker, and each picture once it was read. */
interface RestingSet {
  pictures: ReadonlyMap<string, string>
  maker: ShapeThemeMaker | undefined
  read: Map<string, Artwork | null>
}
/** The sets from outside that are at rest, by id, until each comes again. */
const resting = new Map<string, RestingSet>()
/** The body colours a set from outside gave in its earlier states, in lower case, by the set's id. */
const formerFills = new Map<string, ReadonlySet<string>>()
/** Settled once no set from outside can still be on its way to this page (`holdOutsideSets`); at once where nobody holds. */
let setsOnTheirWay: Promise<void> = Promise.resolve()

/** Counts up each time a set comes, gains pictures or goes. */
let version = 0
const listeners = new Set<() => void>()

const packCache = new Map<string, Artwork | null>()
const textCache = new Map<string, Artwork | null>()
const TEXT_CACHE_LIMIT = 200

/** The pack whose pictures stand in where another theme has none of its own. */
const TILES_THEME = 'tiles'

/** See `setTileSource`. Until it is called no concept has a fall-back. */
let tileSource: (conceptId: string) => string | null | undefined = () => undefined
/**
 * What the source answered for the concepts that have a fall-back, by concept id: each is made once. An id the
 * source does not know is not kept (ids come from files too, and those are not for remembering).
 */
const madeTiles = new Map<string, string | null>()

function tileOf(conceptId: string): string | null | undefined {
  let made: string | null | undefined = madeTiles.get(conceptId)
  if (made === undefined) {
    made = tileSource(conceptId)
    if (made !== undefined) madeTiles.set(conceptId, made)
    else made = standInOf(conceptId)?.text
  }
  return made
}

/** A tile as its text and as the artwork that the text reads as. */
interface ReadTile {
  text: string
  artwork: Artwork | null
}

/** See `setStandInTile`. Until it is called no concept wears a stand-in. */
let standIn: { wornBy: (conceptId: string) => boolean; tile: () => string | null; made?: ReadTile | null } | undefined

/**
 * The tile that stands in for a concept of a pack that this copy of the app does not hold; undefined for every
 * other concept, and where no such tile can be made. It is made and read as artwork once, at the first concept
 * that wears it, and is kept under no concept's id: such ids come from files.
 */
function standInOf(conceptId: string): ReadTile | undefined {
  if (standIn === undefined || !standIn.wornBy(conceptId)) return undefined
  if (standIn.made === undefined) {
    const tile = standIn.tile()
    standIn.made = tile === null ? null : { text: tile, artwork: parseArtwork(tile).artwork }
  }
  return standIn.made ?? undefined
}

/**
 * Says which concepts are of a pack that this copy of the app does not hold (`wornBy`, by the concept's id), and
 * how the one tile that all of them wear is made (`tile`: artwork text, or null when none can be made). A shape of
 * such a concept then stays an artwork shape in every set that draws what it has no picture for.
 *
 * Set once, by src/model/defaults.ts, which knows the concepts.
 */
export function setStandInTile(wornBy: (conceptId: string) => boolean, tile: () => string | null): void {
  standIn = { wornBy, tile }
}

/**
 * Says how a tile is made at run time for a concept, by its id: artwork text; null when none can be made;
 * undefined for a concept that has no fall-back at all (it has no glyph, it is a zone, or there is no such
 * concept), which stays exactly as it was.
 *
 * Set once, by src/model/defaults.ts, which knows the concepts: this file cannot ask it, since it is imported
 * from there.
 */
export function setTileSource(source: (conceptId: string) => string | null | undefined): void {
  tileSource = source
  madeTiles.clear()
  forgetFallbacks()
}

/**
 * Says what a shape is like, by its id, where its own file says so and names a glyph (./wears.ts answers with it
 * for such a shape); undefined for any other id. Set once, by src/model/defaults.ts, for the reason `setTileSource` gives.
 */
export function setLikeSource(source: (conceptId: string) => string | undefined): void {
  readLikeFrom(source)
  forgetFallbacks()
}

/**
 * Forgets every answer that did not come from an id's own file: what stands in for an id, and whether anything
 * does, changes when a theme is added, when the `tiles` pack gains a picture and when the source is set.
 */
function forgetFallbacks(): void {
  for (const id of [...packCache.keys()]) if (!text.has(id)) packCache.delete(id)
}

/**
 * Forgets what was made for these concepts and for no other: the tile of each, and every kept answer for one of
 * them under any theme that did not come from an id's own file. For whoever lays a concept for a while: the next
 * question about such an id is answered by the concept that stands then. No listener is told: nothing of a set
 * came or went.
 */
export function forgetTilesOf(concepts: Iterable<string>): void {
  const gone = new Set(concepts)
  if (gone.size === 0) return
  for (const concept of gone) madeTiles.delete(concept)
  for (const id of [...packCache.keys()]) if (!text.has(id) && gone.has(id.slice(id.indexOf('/') + 1))) packCache.delete(id)
  for (const set of resting.values()) for (const concept of gone) if (!set.pictures.has(concept)) set.read.delete(concept)
}

function hasTheme(id: string): boolean {
  return themes.some((t) => t.id === id)
}

/**
 * The official picture an id is drawn with (its picture id in ./official), or undefined: in a shape theme that
 * is there and is not the classic one, and in a set from outside whether it is there or not, a concept that has
 * an official picture is drawn with it.
 */
function officialPicture(id: string): string | undefined {
  const cut = id.indexOf('/')
  if (cut <= 0) return undefined
  const theme = id.slice(0, cut)
  if (theme === CLASSIC_THEME || !(hasTheme(theme) || isOutsideSet(theme))) return undefined
  return officialPictureOf(id.slice(cut + 1))
}

/**
 * What a set from outside draws a concept with that has no picture of its own in it and no official one: what
 * the set's grammar makes of it, or undefined when the set is not there, brought no grammar, or its grammar has
 * no picture for the concept. Then the `tiles` id of the concept stands in (`standInId`).
 */
function madeBySet(theme: string, concept: string): string | undefined {
  return makers.get(theme)?.(concept) ?? undefined
}

/** The `tiles` id that stands in for an id of a set from outside which nothing of the set answers. */
function standInId(concept: string): string {
  return `${TILES_THEME}/${concept}`
}

/** The pictures that a thread with none of its own was handed (`layHandedPictures`). */
let handed: ReadonlyMap<string, Artwork | null> = new Map()

/**
 * Lays the pictures of a drawing, by the ids that its shapes name, for a thread whose build holds none (the workers':
 * vite.config.ts): they are read before anything here is asked, so that a shape has the outline there that it has on
 * the page. The page itself is handed none.
 */
export function layHandedPictures(pictures: ReadonlyMap<string, Artwork | null>): void {
  handed = pictures
}

/**
 * The artwork text behind an id: the official picture of its concept where it has one (before the theme's own
 * file is looked at: the one rule of the head of this file); else the picture of a pack's own that goes by the
 * id; else the theme's own file, else what stands in for
 * it. Something stands in only in a theme that is there and is not the classic one, and only for a concept that
 * has a fall-back: the `tiles` picture of the concept, else the tile made at run time; and for a concept that
 * no set has drawn yet, the picture it wears.
 */
function textOf(id: string): string | undefined {
  const official = officialPicture(id)
  if (official !== undefined) return officialText(official)
  const ofPack = packPictures.get(id)
  if (ofPack !== undefined) return ofPack
  const own = text.get(id)
  if (own !== undefined) return own
  const cut = id.indexOf('/')
  if (cut <= 0) return undefined
  const theme = id.slice(0, cut)
  const concept = id.slice(cut + 1)
  if (theme === CLASSIC_THEME) return undefined
  // A set from outside, there or not: its grammar's picture, else exactly what `tiles` answers for the concept
  // (its file, else the tile made at run time), whether or not the concept has a glyph.
  if (isOutsideSet(theme)) return madeBySet(theme, concept) ?? text.get(standInId(concept)) ?? tileOf(concept) ?? wornText(TILES_THEME, concept)
  if (!hasTheme(theme)) return undefined
  const made = tileOf(concept)
  if (made === undefined) return wornText(theme, concept)
  return text.get(standInId(concept)) ?? made ?? undefined
}

/** What a theme answers for the concept whose picture `concept` wears (./wears.ts); undefined where it wears none. */
function wornText(theme: string, concept: string): string | undefined {
  const worn = wearsPictureOf(concept)
  return worn === undefined ? undefined : textOf(`${theme}/${worn}`)
}

function tell(): void {
  version++
  for (const listener of [...listeners]) listener()
}

const NOTHING_TO_TAKE_BACK = (): void => undefined

/**
 * Lays the pictures that a pack draws its own shapes with, by the ids of the shapes, as artwork text that was
 * read whole (the loader of a pack hands on no other: src/packs/take.ts). Each goes by "<pack>/<shape id>" from
 * then on. Answers the function that takes them back.
 */
export function registerPackPictures(pack: string, pictures: ReadonlyMap<string, string>): () => void {
  if (pictures.size === 0) return NOTHING_TO_TAKE_BACK
  const laid = [...pictures].map(([shape, svg]) => {
    const id = `${pack}/${shape}`
    packPictures.set(id, svg)
    packPictureIds.set(shape, id)
    packCache.delete(id)
    return [shape, id] as const
  })
  tell()
  return () => {
    for (const [shape, id] of laid) {
      if (packPictureIds.get(shape) === id) packPictureIds.delete(shape)
      packPictures.delete(id)
      packCache.delete(id)
    }
    tell()
  }
}

/** The id that a shape's picture of its pack's own goes by ("<pack>/<shape id>"), or null for a shape whose pack draws none. */
export function packPictureId(shapeId: string): string | null {
  return packPictureIds.get(shapeId) ?? null
}

/**
 * Adds a shape theme (or adds artwork to one that is there): `artworks` maps concept ids to artwork text, and
 * `maker`, where a set brings one, draws the concepts the set has no picture for (a set from outside only: see
 * the head of this file). The ONE way a set comes in: the shipped sets of builtin/ below, a set a person or an
 * agent adds while the app runs, a test's own.
 *
 * It answers the function that takes back what this call brought, once: for the call that added the set, the
 * whole set (its row, every picture and the maker it has by then, what was remembered of it; a set from outside
 * is at rest from then on, until it comes again: `lookArtwork`); for a call that
 * added artwork to a set that was there, those pictures and that maker, each put back to what it replaced
 * unless another call changed it since. Whoever draws is told both times (`subscribeShapeThemes`).
 *
 * It looks at nothing: what is not artwork is no picture (`packArtwork`). A set from outside passes
 * `checkIconSet` (./check.ts) before it gets here.
 */
export function registerShapeTheme(theme: ShapeTheme, artworks: Readonly<Record<string, string>>, maker?: ShapeThemeMaker): () => void {
  if (theme.id === CLASSIC_THEME) return NOTHING_TO_TAKE_BACK
  const added = !hasTheme(theme.id)
  resting.delete(theme.id)
  if (added) themes.splice(themes.length - 1, 0, theme)
  /** What each id answered before this call, for the way back. */
  const before = new Map<string, string | undefined>()
  for (const [concept, svg] of Object.entries(artworks)) {
    const id = `${theme.id}/${concept}`
    before.set(id, text.get(id))
    text.set(id, svg)
    packCache.delete(id)
  }
  const makerBefore = makers.get(theme.id)
  if (maker) makers.set(theme.id, maker)
  forgetFallbacks()
  tell()

  let taken = false
  return () => {
    if (taken) return
    taken = true
    if (added) {
      const at = themes.findIndex((t) => t.id === theme.id)
      if (at >= 0) themes.splice(at, 1)
      const prefix = `${theme.id}/`
      const pictures = new Map<string, string>()
      for (const [id, svg] of [...text]) {
        if (!id.startsWith(prefix)) continue
        pictures.set(id.slice(prefix.length), svg)
        text.delete(id)
      }
      for (const id of [...packCache.keys()]) if (id.startsWith(prefix)) packCache.delete(id)
      if (isOutsideSet(theme.id)) layAtRest(theme.id, pictures, makers.get(theme.id))
      makers.delete(theme.id)
    } else {
      for (const [id, was] of before) {
        const concept = id.slice(theme.id.length + 1)
        if (text.get(id) !== artworks[concept]) continue
        if (was === undefined) text.delete(id)
        else text.set(id, was)
        packCache.delete(id)
      }
      if (maker && makers.get(theme.id) === maker) {
        if (makerBefore) makers.set(theme.id, makerBefore)
        else makers.delete(theme.id)
      }
    }
    forgetFallbacks()
    tell()
  }
}

function layAtRest(id: string, pictures: ReadonlyMap<string, string>, maker: ShapeThemeMaker | undefined): void {
  resting.set(id, { pictures, maker, read: new Map() })
}

/**
 * Lays a set from outside at rest that nobody draws here: what the shelf holds of a set that is switched off, or
 * offered and not added, when the page opens (a set that is given back while the app runs rests by itself).
 * Nothing for a set that is there, and for an id that is no set from outside.
 */
export function restShapeTheme(id: string, artworks: Readonly<Record<string, string>>, maker?: ShapeThemeMaker): void {
  if (isOutsideSet(id) && !hasTheme(id)) layAtRest(id, new Map(Object.entries(artworks)), maker)
}

/** True for a set from outside of which this app knows nothing: it is not there and it is not at rest. */
export function isUnknownSet(id: string): boolean {
  return isOutsideSet(id) && !hasTheme(id) && !resting.has(id)
}

/**
 * Says which body colours a set from outside gave in its earlier states (its former papers), as its shelf
 * remembers them. Said before the set comes in, so that whoever hears of the set finds them; known, also while
 * the set rests, until they are said anew.
 */
export function setFormerFills(setId: string, fills: readonly string[]): void {
  if (fills.length === 0) formerFills.delete(setId)
  else formerFills.set(setId, new Set(fills.map((fill) => fill.toLowerCase())))
}

/** True for a body colour a set gave in an earlier state: the set's colour still, never one a person chose. */
export function isFormerFill(setId: string, fill: string): boolean {
  return formerFills.get(setId)?.has(fill.toLowerCase()) === true
}

/** The body colours a set gave in its earlier states, as they were said last (`setFormerFills`): another list after each change of its paper. */
export function formerFillsOf(setId: string): readonly string[] {
  return [...(formerFills.get(setId) ?? [])]
}

/**
 * Says until when a set from outside may still be on its way to this page: the page's start for icon sets gives
 * the moment the first taking is over, or the longest a set is waited for where the shelf does not answer
 * (src/ui/extend/icons/start.ts). Until then a drawing that names such a set shows what stands in, and whatever
 * must not be made with a stand-in waits (`officialArtReady`).
 */
export function holdOutsideSets(until: Promise<void>): void {
  setsOnTheirWay = until
}

/**
 * Tells `listener` each time a set comes, gains pictures or goes: what a list of sets, and anything that draws
 * a picture, draws again for (`shapeThemesVersion` counts up). Returns how to stop listening.
 */
export function subscribeShapeThemes(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Counts up each time a set comes, gains pictures or goes. */
export function shapeThemesVersion(): number {
  return version
}

/** The pictures of the shipped sets, by set and by concept id: builtin/<set>/iconSet/<concept id>.svg. */
function shippedPictures(): Map<string, Record<string, string>> {
  const bySet = new Map<string, Record<string, string>>()
  for (const [path, svg] of Object.entries(files)) {
    const parts = path.split('/')
    const set = parts[parts.length - 3]
    const concept = parts[parts.length - 1].slice(0, -'.svg'.length)
    let pictures = bySet.get(set)
    if (!pictures) bySet.set(set, (pictures = {}))
    pictures[concept] = svg
  }
  return bySet
}

// The sets the app ships, each handed in by the one call every set comes through, in the order their
// small files give. A set without a picture is no set: where a build leaves the pictures out (the worker's:
// vite.config.ts), none is handed in. What the call answers is dropped: a built-in set is never taken back.
{
  const bySet = shippedPictures()
  for (const { id, name, description } of SHIPPED_SETS) {
    const pictures = bySet.get(id)
    if (pictures) registerShapeTheme({ id, name, description }, pictures)
  }
}

/** Every shape theme, in menu order; the classic theme (basic shapes) is always last. */
export function shapeThemes(): readonly ShapeTheme[] {
  return themes
}

export function isShapeTheme(id: unknown): id is string {
  return typeof id === 'string' && themes.some((t) => t.id === id)
}

/** The theme new diagrams start with: the first one that has artwork, else the classic shapes. */
export function defaultShapeTheme(): string {
  return themes[0].id
}

/**
 * The id a theme's artwork for a concept goes by ("<theme>/<concept id>"), or null when it has none: the theme
 * has no file for the concept, and nothing stands in for it (see the head of this file). For a set from outside
 * it answers whether the set is there or not: a drawing in such a set keeps its ids, and a shape added while
 * the set is away names the set.
 */
export function themeArtId(themeId: string, conceptId: string): string | null {
  const id = `${themeId}/${conceptId}`
  return textOf(id) !== undefined ? id : null
}

/**
 * Ids of all built-in artworks that have a file of their own and are drawn with it ("<theme>/<concept id>"),
 * sorted. A theme's file for a concept that has an official picture is never shown and is not among them.
 */
export function packArtIds(): string[] {
  return [...text.keys()].filter((id) => officialPicture(id) === undefined).sort()
}

/**
 * True for the art id of a shape that is drawn with an official picture: its colours are its maker's (a fill
 * does not repaint it) and it is not turned. False in the classic theme, where the concept is a plain shape.
 */
export function isOfficialArt(id: string | undefined | null): boolean {
  return !!id && officialPicture(id) !== undefined
}

/**
 * True for a shape that is drawn with an official picture: an artwork shape that names one and carries no
 * picture of its own. What the fill and the turning of a shape ask (see `isOfficialArt`).
 */
export function hasOfficialArt(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>): boolean {
  return node.kind === 'art' && !node.artSvg && isOfficialArt(node.art)
}

/** Every shape of a document, in any of its diagrams: the one that is open, those inside its shapes and those underneath the open one. */
function* shapesOf(doc: ArchDocument): Generator<NodeItem> {
  for (const diagram of [doc, ...Object.values(doc.diagrams ?? {}), ...(doc.trail ?? [])]) yield* Object.values(diagram.nodes)
}

/**
 * Which official pictures of a document are waited for: `all` that it is drawn with, in a file as on the stage,
 * or those that its `shapes` are made of alone, without the sign that a zone wears: for a file that is made
 * without a sign whose picture cannot be had.
 */
type PicturesAsked = 'all' | 'shapes'

/** The official pictures a shape is drawn with: the one its artwork names and, where all are asked for, the one of the sign it wears. */
function officialPicturesOf(node: NodeItem, asked: PicturesAsked): string[] {
  const own = hasOfficialArt(node) ? officialPicture(node.art ?? '') : undefined
  const sign = asked === 'all' ? signOf(node)?.artwork : undefined
  return [own, sign].filter((picture) => picture !== undefined)
}

/** The sets of official pictures that are not in the bundle from the start and that a shape of the document is drawn with. */
function laterSetsOf(doc: ArchDocument, asked: PicturesAsked): LaterSet[] {
  const sets = new Set<LaterSet>()
  for (const node of shapesOf(doc)) {
    for (const picture of officialPicturesOf(node, asked)) {
      const set = officialSetOf(picture)
      if (set !== undefined) sets.add(set)
    }
  }
  return [...sets]
}

/** True when a shape of the document names a picture of a set from outside that is not there: one that is away, or still on its way. */
function namesAbsentOutsideSet(doc: ArchDocument): boolean {
  for (const { art, artSvg } of shapesOf(doc)) {
    if (artSvg || !art) continue
    const set = art.slice(0, Math.max(0, art.indexOf('/')))
    if (isOutsideSet(set) && !hasTheme(set)) return true
  }
  return false
}

/**
 * What every export waits for, so that none is made with a square that lacks its sign, nor with what stands in
 * for a set that is on its way. Settled when no official picture that comes later was asked for, or when those
 * pictures are there; rejects with one sentence when they could not be fetched (./official/loader.ts). By itself
 * it starts no download.
 *
 * Given the document that is about to be exported, it asks for those pictures first when a shape of ANY of its
 * diagrams is drawn with one. An export draws shapes the stage has not drawn (a diagram inside a shape that is
 * not open, which a deck has a section for and a story steps into; a diagram opened this very moment), and
 * nobody has asked for their pictures yet. `asked` says which: a picture of the stage waits for the sign of a
 * zone as a file of the flat drawing does, so that one taken before the zone was ever drawn shows its sign.
 *
 * And where a shape of the document names a set from outside that is not there, it waits first until no set
 * can still be on its way (`holdOutsideSets`): a picture taken just after the page opened shows the set's own
 * pictures. A set that is away for good by then (switched off, not in this app) is exported with its stand-ins.
 */
export async function officialArtReady(doc?: ArchDocument, asked: PicturesAsked = 'all'): Promise<void> {
  if (doc && namesAbsentOutsideSet(doc)) await setsOnTheirWay
  if (doc) await officialArtOf(doc, asked)
  return officialArtAskedFor()
}

/**
 * Fetches the official pictures that this document is drawn with, and waits for no other: settled when its own
 * sets are there, rejected with the one sentence when one of them could not be fetched. For whoever draws many
 * documents in one process (the server), where a set that another document asked for is not this one's to wait for.
 */
export async function officialArtOf(doc: ArchDocument, asked: PicturesAsked = 'all'): Promise<void> {
  await Promise.all(laterSetsOf(doc, asked).map((set) => loadOfficialArt(set)))
}

/**
 * Waits as `officialArtReady` does and settles all the same where the pictures could not be fetched: for what
 * is made either way (the design document, the preview of an export), which then draws a zone without its sign
 * rather than not at all.
 */
export function officialArtSettled(doc: ArchDocument): Promise<void> {
  return officialArtReady(doc).catch(() => undefined)
}

export { loadOfficialArt, OFFICIAL_ART_FAILED, officialArtVersion, officialArtwork, officialArtworkAtHand, officialConceptIds, subscribeOfficialArt }

/**
 * A built-in artwork by id ("<theme>/<concept id>"), or null when there is none or it is not valid artwork. An
 * id that has no file of its own is answered with the `tiles` picture of its concept, else with a tile made at
 * run time, when the concept has a glyph (see the head of this file).
 *
 * A concept that has an official picture is answered with ONE object under every theme's id, and so is every
 * concept that carries the same picture: one parse, one footprint, one geometry.
 */
export function packArtwork(id: string | undefined | null): Artwork | null {
  if (!id) return null
  const laid = handed.get(id)
  if (laid !== undefined) return laid
  const official = officialPicture(id)
  if (official !== undefined) return officialArtwork(official)
  // An id of a set from outside that nothing of the set answers is drawn with the very object the `tiles` id of
  // its concept is drawn with, and is not remembered: such ids come from files, with any set's name in them.
  const cut = id.indexOf('/')
  if (cut > 0 && isOutsideSet(id.slice(0, cut)) && !text.has(id) && madeBySet(id.slice(0, cut), id.slice(cut + 1)) === undefined) {
    const standIn = standInId(id.slice(cut + 1))
    return textOf(standIn) === undefined ? null : packArtwork(standIn)
  }
  let art = packCache.get(id)
  if (art === undefined) {
    const svg = textOf(id)
    // The stand-in of a pack that is not here is one object under every id that wears it, and no id is remembered.
    const worn = cut > 0 ? standInOf(id.slice(cut + 1)) : undefined
    if (worn !== undefined && svg === worn.text) return worn.artwork
    art = svg ? parseArtwork(svg).artwork : null
    packCache.set(id, art)
  }
  return art
}

/** What a set at rest draws an id with (its own picture, else its maker's), or null: no such set, or it has no picture for the concept. */
function restingArtwork(id: string): Artwork | null {
  const cut = id.indexOf('/')
  const set = cut > 0 ? resting.get(id.slice(0, cut)) : undefined
  if (!set) return null
  const concept = id.slice(cut + 1)
  let art = set.read.get(concept)
  if (art === undefined) {
    const svg = set.pictures.get(concept) ?? set.maker?.(concept)
    // An id that is no concept of the set is not remembered: ids come from files too.
    if (!svg) return null
    art = parseArtwork(svg).artwork
    set.read.set(concept, art)
  }
  return art
}

/**
 * The picture a NEW shape takes its box and its body colour from, by the art id it will name: the picture the
 * id is drawn with (`packArtwork`), with ONE exception. A set from outside at rest is not drawn (Icon tiles
 * stand in), yet a shape made meanwhile must be the set's in size and colour, or it stays an Icon tile's size
 * and colour under the set's own picture once the set is back; and a step to another theme must find the set's
 * own look to scale from. So for such a set the answer is the set's own picture of the concept. An official
 * picture comes before it, as everywhere.
 */
export function lookArtwork(id: string | undefined | null): Artwork | null {
  const drawn = packArtwork(id)
  if (!id || officialPicture(id) !== undefined) return drawn
  return restingArtwork(id) ?? drawn
}

/** Parses artwork text once and remembers the result (shapes are redrawn often, their artwork rarely changes). */
export function artworkFromText(svg: string): Artwork | null {
  let art = textCache.get(svg)
  if (art === undefined) {
    art = parseArtwork(svg).artwork
    if (textCache.size >= TEXT_CACHE_LIMIT) textCache.delete(textCache.keys().next().value as string)
    textCache.set(svg, art)
  }
  return art
}

/** The artwork of a shape: its own if it carries one, else the built-in one it names. Null for ordinary shapes. */
export function artworkFor(node: Pick<NodeItem, 'art' | 'artSvg'>): Artwork | null {
  if (node.artSvg) return artworkFromText(node.artSvg)
  return packArtwork(node.art)
}
