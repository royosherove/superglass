import { parseArtwork } from '../parse'
import type { Artwork } from '../parse'

/**
 * Official pictures: the icons a maker publishes for its own services, drawn with form and colours unchanged
 * (today AWS's; see builtin/aws/official/NOTICE.md for whose they are, where they come from and what "unchanged"
 * means).
 *
 * They are not a shape theme: ONE picture serves a concept in every shape theme that has pictures (the rule is in
 * ../registry.ts, `textOf`). The files lie in the folder of their maker's pack, builtin/aws/official, beside their
 * notice, and this folder holds the code that hands them out. They are written by scripts/aws-icons.mjs and by
 * nothing else:
 *
 * - index.json: every picture with the colour of its square and whether it is of the first set, and
 *   every concept that carries another's picture (a part of a service carries its service's).
 * - first/<id>.svg: the pictures the first paint waits for, in the bundle like the themes' own.
 * - rest/<id>.svg: the others, ONE chunk of their own (./rest.ts), fetched the first time one of them
 *   is asked for, and by `loadOfficialArt`.
 * - resources/<id>.svg: AWS's resource icons (a bucket, a Lambda function: a sign alone, on no square),
 *   ONE more chunk of their own (./resources.ts), fetched the first time one of THEM is asked for: a service of
 *   the rest does not fetch them, and they do not fetch the rest.
 *
 * Until its chunk is there, a picture that comes later is answered at once with a square alone, in its colour
 * and at its final size: a shape made with it is an artwork shape from the first moment, with the footprint it
 * keeps. When the chunk comes, those answers are forgotten and whoever listens is told (`subscribeOfficialArt`).
 *
 * An official picture is handed out with NO body: a shape's fill colour paints the body of its picture, and
 * the colours of an official picture are its maker's. `bodyFill` is still the square's colour.
 */

export interface OfficialIndex {
  /** The day of the release the pictures were converted from. */
  release: string
  pictures: Record<string, { colour: string; first?: boolean }>
  /** Concept id to the picture it is drawn with, for a concept that has no picture of its own. */
  carries: Record<string, string>
  /** The resource icons: the side every one of them has, and each with the colour of its sign. */
  resources: { side: number; pictures: Record<string, string> }
}

/** The sets of pictures that are not in the bundle from the start, each one chunk. */
export type LaterSet = 'rest' | 'resources'

/** What a person and an export are told when pictures that come later could not be fetched. */
export const OFFICIAL_ART_FAILED = 'The AWS pictures could not be loaded. Try again.'

/**
 * After a fetch that failed, a picture of that set that is merely looked up again (a shape drawn again, a tile of
 * the library) starts the next fetch only this many milliseconds later: a stage that is redrawn sixty times a second
 * while the network is gone must not ask sixty times a second. Whoever asks outright (`loadOfficialArt`, an
 * export through `officialArtReady`) is tried again at once.
 */
export const RETRY_AFTER = 5000

const indexes = import.meta.glob('../../../builtin/aws/official/index.json', { import: 'default', eager: true }) as Record<string, OfficialIndex>
const firstFiles = import.meta.glob('../../../builtin/aws/official/first/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** The one file that the pattern names, under whatever key it comes; with no such file there is no picture and nothing throws. */
const index: OfficialIndex = Object.values(indexes)[0] ?? { release: '', pictures: {}, carries: {}, resources: { side: 0, pictures: {} } }
/** The side of a service's picture (scripts/aws-icons.mjs writes every one at this size). */
const SERVICE_SIDE = 100

/** Picture id from the path of its file ("../../../builtin/aws/official/first/bedrock.svg"). */
export function pictureIdOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1, -'.svg'.length)
}

const first = new Map<string, string>()
for (const [path, svg] of Object.entries(firstFiles)) first.set(pictureIdOf(path), svg)

type Texts = Readonly<Record<string, string>>

/** A set that comes later, as it stands now. */
interface Later {
  /** Its pictures once they have come, by picture id; null until then. */
  texts: Map<string, string> | null
  /** How it is fetched: its chunk. A test puts its own in (`setOfficialRestLoader`, `setOfficialResourcesLoader`). */
  load: () => Promise<Texts>
  /** A picture of it was asked for. */
  wanted: boolean
  loading: Promise<void> | null
  failure: string | null
  /** When the last fetch failed (Date.now()); see `RETRY_AFTER`. */
  failedAt: number
}

const notAsked = (load: () => Promise<Texts>): Later => ({ texts: null, load, wanted: false, loading: null, failure: null, failedAt: 0 })

const later: Record<LaterSet, Later> = {
  rest: notAsked(() => import('./rest').then((module) => module.REST)),
  resources: notAsked(() => import('./resources').then((module) => module.RESOURCES)),
}
const LATER_SETS = Object.keys(later) as LaterSet[]
let version = 0
const listeners = new Set<() => void>()
const artworks = new Map<string, Artwork | null>()

function tell(): void {
  for (const listener of [...listeners]) listener()
}

const isResource = (pictureId: string): boolean => Object.hasOwn(index.resources.pictures, pictureId)

/** The square alone, of a picture's own size, that stands in for one that has not come yet. */
function squareText(colour: string, side: number): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" data-height="20">\n` +
    `  <rect x="0" y="0" width="${side}" height="${side}" fill="${colour}" data-role="body"/>\n</svg>\n`
  )
}

/** The picture a concept is drawn with: its own, or the one it carries. Undefined for a concept that has none. */
export function officialPictureOf(conceptId: string): string | undefined {
  if (Object.hasOwn(index.pictures, conceptId) || isResource(conceptId)) return conceptId
  return Object.hasOwn(index.carries, conceptId) ? index.carries[conceptId] : undefined
}

/**
 * Every concept id that is drawn with the icon of a SERVICE (its own or one it carries), sorted. A part of a
 * service is among them only where it carries its service's icon; a part that has its resource icon is drawn
 * with that sign and no square.
 */
export function officialConceptIds(): string[] {
  return [...Object.keys(index.pictures), ...Object.keys(index.carries)].sort()
}

/** The colour of a picture: of a service's square or of a resource's sign, as the index has it. */
export function officialColour(pictureId: string): string | undefined {
  if (isResource(pictureId)) return index.resources.pictures[pictureId]
  return Object.hasOwn(index.pictures, pictureId) ? index.pictures[pictureId].colour : undefined
}

/** The set a picture comes with when it is not in the bundle from the start; undefined for one of the first set, and for no picture. */
export function officialSetOf(pictureId: string): LaterSet | undefined {
  if (isResource(pictureId)) return 'resources'
  return Object.hasOwn(index.pictures, pictureId) && !first.has(pictureId) ? 'rest' : undefined
}

/**
 * The artwork text of a picture as it can be had now: its file, or a square alone while its set has not come.
 * Asking for the text starts no download.
 */
export function officialText(pictureId: string): string | undefined {
  const colour = officialColour(pictureId)
  if (colour === undefined) return undefined
  const set = officialSetOf(pictureId)
  return first.get(pictureId) ?? (set && later[set].texts?.get(pictureId)) ?? squareText(colour, isResource(pictureId) ? index.resources.side : SERVICE_SIDE)
}

/**
 * The artwork of a picture: one object for everyone who asks, whatever the theme and whichever concept carries
 * it. For a picture whose set has not come it is the square alone, and asking starts the download of that set.
 */
export function officialArtwork(pictureId: string): Artwork | null {
  let art = artworks.get(pictureId)
  if (art === undefined) {
    const svg = officialText(pictureId)
    const parsed = svg === undefined ? null : parseArtwork(svg).artwork
    // No body: nothing of an official picture takes a shape's fill colour.
    art = parsed && { ...parsed, elements: parsed.elements.map((e) => (e.role === 'detail' ? e : { ...e, role: 'detail' as const })) }
    artworks.set(pictureId, art)
  }
  const set = officialSetOf(pictureId)
  if (set !== undefined && later[set].texts === null) {
    if (later[set].failure === null || Date.now() - later[set].failedAt >= RETRY_AFTER) void ask(set)
  }
  return art
}

/**
 * The artwork of a picture where it is there: null while its set has not come, and asking starts no download.
 * For what is written into a file, where a square in place of a picture would stay.
 */
export function officialArtworkAtHand(pictureId: string): Artwork | null {
  const set = officialSetOf(pictureId)
  return set !== undefined && later[set].texts === null ? null : officialArtwork(pictureId)
}

/** Forgets what was answered for the pictures of a set: whoever listens asks for them again. */
function forget(set: LaterSet): void {
  for (const id of [...artworks.keys()]) if (officialSetOf(id) === set) artworks.delete(id)
}

function arrived(set: LaterSet, texts: Texts): void {
  const state = later[set]
  state.texts = new Map(Object.entries(texts))
  state.loading = null
  state.failure = null
  forget(set)
  version++
  tell()
}

/**
 * Fetches a set unless it is there or on its way. The first fetch that fails is tried once more by itself;
 * after that has failed too, each ask is one try and no more: never a loop.
 */
function ask(set: LaterSet): Promise<void> {
  const state = later[set]
  if (state.texts !== null) return Promise.resolve()
  state.wanted = true
  if (state.loading) return state.loading
  const attempt = (): Promise<Texts> => new Promise((resolve) => resolve(state.load()))
  const tried: Promise<Texts> = state.failure === null ? attempt().catch(() => attempt()) : attempt()
  const load: Promise<void> = tried.then(
    (texts) => arrived(set, texts),
    () => {
      // The set as it stands now: a test may have put another loader in since.
      const now = later[set]
      now.loading = null
      now.failure = OFFICIAL_ART_FAILED
      now.failedAt = Date.now()
      tell()
      throw new Error(OFFICIAL_ART_FAILED)
    },
  )
  // Most who ask do not wait for the answer: a failure is theirs to read from `officialArtFailure`.
  load.catch(() => undefined)
  state.loading = load
  return load
}

/**
 * Fetches the pictures of a set that comes later: the rest of the services' icons unless another is named (the
 * library's AWS part calls this when it opens). Settles when they are there; rejects with "The AWS pictures
 * could not be loaded. Try again." when the fetch failed (the first is tried twice). Asking again tries once more.
 */
export function loadOfficialArt(set: LaterSet = 'rest'): Promise<void> {
  return ask(set)
}

/**
 * Settled when no picture that comes later was asked for, or when every set that was asked for is there: what
 * every export waits for, so that none is made with a square that lacks its sign. It starts no download of a
 * set nothing was asked of. Where one was, it waits for the fetch on its way, and after a fetch that failed it
 * tries once more: it rejects with "The AWS pictures could not be loaded. Try again." when that fails too.
 */
export function officialArtReady(): Promise<void> {
  const awaited = LATER_SETS.filter((set) => later[set].wanted && later[set].texts === null)
  if (awaited.length === 0) return Promise.resolve()
  return Promise.all(awaited.map(ask)).then(() => undefined)
}

/**
 * Tells `listener` when the pictures of a set have come (the pictures then differ: `officialArtVersion`
 * counts up) and when fetching them has failed (`officialArtFailure` says so). Returns how to stop listening.
 */
export function subscribeOfficialArt(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Counts up each time official pictures arrive: what a component that draws one reads to draw again. */
export function officialArtVersion(): number {
  return version
}

/** The sentence to tell a person while the last fetch of a set has failed; null otherwise. */
export function officialArtFailure(): string | null {
  return LATER_SETS.map((set) => later[set].failure).find((failure) => failure !== null) ?? null
}

function setLoader(set: LaterSet, load: () => Promise<Texts>): void {
  later[set] = notAsked(load)
  forget(set)
}

/**
 * For tests: says how the rest is fetched from now on, and forgets that it ever came, so that a test sees the
 * square first and decides when (and whether) the pictures arrive.
 */
export function setOfficialRestLoader(loader: () => Promise<Texts>): void {
  setLoader('rest', loader)
}

/** For tests: the same for the resource icons. */
export function setOfficialResourcesLoader(loader: () => Promise<Texts>): void {
  setLoader('resources', loader)
}
