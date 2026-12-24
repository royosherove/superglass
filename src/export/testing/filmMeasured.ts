/*
 * For rows that hold an MP4 by its bytes: the boxes at its top, the entry of its pictures with the H.264 profile
 * and the pixels, its sides and its pictures a second, and what of them is not of the kind that a slide takes.
 * Bytes in, measures out. A file that is cut short or laid wrongly is answered, never thrown at: what the walk
 * met stands in `said`, and a byte past the end reads as 0.
 */

/** The most boxes that one reading walks through, all levels together. */
export const BOXES_READ_AT_MOST = 2000

export interface Sides {
  width: number
  height: number
}

/** What the first parameter set of the pictures says. */
export interface PixelsMeasured {
  profile: number
  level: number
  /** chroma_format_idc: 1 is 4:2:0. */
  chroma: number
  lumaBits: number
  chromaBits: number
}

export interface FilmMeasured {
  /** The names of the boxes at the top, in their order; one whose size runs past the end reads "<name>, cut". */
  top: string[]
  /** What the walk met that ended it early, a sentence each. */
  said: string[]
  moov: boolean
  /** A measure, no fault: whether the head of the film stands before its pictures. */
  moovBeforeMdat: boolean
  tracks: number
  soundTracks: number
  /** The name of the entry of the pictures: avc1 for H.264 with its parameter sets in the head. */
  entry: string | null
  inAvcC: { profile: number; level: number } | null
  inParameterSet: PixelsMeasured | null
  entrySides: Sides | null
  trackSides: Sides | null
  timeScale: number | null
  /** The table of times of the pictures: so many pictures, each so many steps of the time scale long. */
  stepRuns: Array<{ pictures: number; step: number }>
  pictures: number
  /** Where every picture is as long as every other: so many pictures in so many seconds, in least whole numbers. */
  rate: { pictures: number; seconds: number } | null
}

interface Box {
  name: string
  /** Where the box begins, and where what it holds begins and ends (the end of the bytes at the most). */
  at: number
  from: number
  to: number
  cut: boolean
}

interface Walk {
  bytes: Uint8Array
  left: number
  said: string[]
}

const whole = (bytes: Uint8Array, at: number, count: number): number => {
  let value = 0
  for (let index = 0; index < count; index += 1) value = value * 256 + (bytes[at + index] ?? 0)
  return value
}
const letters = (bytes: Uint8Array, at: number): string => String.fromCharCode(...Array.from({ length: 4 }, (_, index) => bytes[at + index] ?? 0))

/** The boxes that stand one after another from `from` to `to`. */
function boxesIn(walk: Walk, from: number, to: number): Box[] {
  const boxes: Box[] = []
  let at = from
  while (at + 8 <= to) {
    if (walk.left === 0) {
      walk.said.push(`more than ${BOXES_READ_AT_MOST} boxes: the rest is not read`)
      break
    }
    walk.left -= 1
    const short = whole(walk.bytes, at, 4)
    const name = letters(walk.bytes, at + 4)
    // A size of 1 says that the size follows the name in eight bytes; a size of 0 that the box runs to the end.
    const head = short === 1 ? 16 : 8
    const size = short === 0 ? to - at : short === 1 ? whole(walk.bytes, at + 8, 8) : short
    if (size < head || at + head > to) {
      walk.said.push(`${name} at ${at} says a size of ${size}, under its own head`)
      break
    }
    const cut = at + size > to
    boxes.push({ name, at, from: at + head, to: Math.min(at + size, to), cut })
    if (cut) {
      walk.said.push(`${name} at ${at} is cut: its size runs past the end`)
      break
    }
    at += size
  }
  return boxes
}

const inside = (walk: Walk, box: Box | undefined, skip = 0): Box[] => (box ? boxesIn(walk, box.from + skip, box.to) : [])
const named = (boxes: Box[], name: string): Box | undefined => boxes.find((box) => box.name === name)

/** The bytes of a parameter set without the bytes that guard against a start code: of 0, 0, 3 the 3 goes. */
function unguarded(set: Uint8Array): number[] {
  const bytes: number[] = []
  let zeros = 0
  for (const value of set) {
    if (zeros >= 2 && value === 3) {
      zeros = 0
      continue
    }
    bytes.push(value)
    zeros = value === 0 ? zeros + 1 : 0
  }
  return bytes
}

/** The numbers of a parameter set, bit by bit: `u` a number of so many bits, `ue` one in the standard's code of leading zeros. */
function bitsOf(bytes: number[]): { u: (count: number) => number; ue: () => number } {
  let at = 0
  const u = (count: number): number => {
    let value = 0
    for (let index = 0; index < count; index += 1, at += 1) value = value * 2 + (((bytes[at >> 3] ?? 0) >> (7 - (at & 7))) & 1)
    return value
  }
  const ue = (): number => {
    let zeros = 0
    // Past the end every bit is 0: the count stops at 32, and the number is then one that no film says.
    while (zeros < 32 && u(1) === 0) zeros += 1
    return 2 ** zeros - 1 + u(zeros)
  }
  return { u, ue }
}

/** The profiles whose parameter set says its pixels (the syntax of the sequence parameter set in H.264); every other is 4:2:0 at eight bits by the standard, Baseline (66) and Main (77) among them. */
const SAYS_ITS_PIXELS = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135])

/** What a sequence parameter set says, from the byte that names the unit on. */
function parameterSetRead(set: Uint8Array): PixelsMeasured {
  const { u, ue } = bitsOf(unguarded(set.subarray(1)))
  const profile = u(8)
  u(8)
  const level = u(8)
  ue()
  if (!SAYS_ITS_PIXELS.has(profile)) return { profile, level, chroma: 1, lumaBits: 8, chromaBits: 8 }
  const chroma = ue()
  if (chroma === 3) u(1)
  const lumaBits = ue() + 8
  return { profile, level, chroma, lumaBits, chromaBits: ue() + 8 }
}

type OfTrack = Pick<FilmMeasured, 'entry' | 'inAvcC' | 'inParameterSet' | 'entrySides' | 'trackSides' | 'timeScale' | 'stepRuns'>

/** What a track of pictures says of itself. */
function picturesRead(walk: Walk, parts: Box[], media: Box[]): OfTrack {
  const { bytes } = walk
  const head = named(parts, 'tkhd')
  const time = named(media, 'mdhd')
  const tables = inside(walk, named(inside(walk, named(media, 'minf')), 'stbl'))
  // The list of entries begins after eight bytes; an entry of pictures holds 78 bytes before its own boxes, its sides at 24 and 26.
  const entry = inside(walk, named(tables, 'stsd'), 8)[0] as Box | undefined
  const config = named(inside(walk, entry, 78), 'avcC')
  const times = named(tables, 'stts')
  const runs = times ? Math.min(whole(bytes, times.from + 4, 4), Math.floor((times.to - times.from - 8) / 8)) : 0
  return {
    entry: entry?.name ?? null,
    inAvcC: config ? { profile: bytes[config.from + 1] ?? 0, level: bytes[config.from + 3] ?? 0 } : null,
    // The first set begins after six bytes of the box and two of its own length.
    inParameterSet: config && (bytes[config.from + 5] ?? 0) % 32 > 0 ? parameterSetRead(bytes.subarray(config.from + 8, Math.min(config.from + 8 + whole(bytes, config.from + 6, 2), config.to))) : null,
    entrySides: entry ? { width: whole(bytes, entry.from + 24, 2), height: whole(bytes, entry.from + 26, 2) } : null,
    // The sides are the last eight bytes of the head of a track, each with 16 bits behind the point.
    trackSides: head ? { width: whole(bytes, head.to - 8, 4) / 65536, height: whole(bytes, head.to - 4, 4) / 65536 } : null,
    timeScale: time ? whole(bytes, time.from + (bytes[time.from] === 1 ? 20 : 12), 4) : null,
    stepRuns: Array.from({ length: Math.max(0, runs) }, (_, index) => ({ pictures: whole(bytes, times!.from + 8 + index * 8, 4), step: whole(bytes, times!.from + 12 + index * 8, 4) })),
  }
}

const NO_PICTURES: OfTrack = { entry: null, inAvcC: null, inParameterSet: null, entrySides: null, trackSides: null, timeScale: null, stepRuns: [] }
const common = (a: number, b: number): number => (b === 0 ? a : common(b, a % b))

/** What the bytes of an MP4 say of the film in them. */
export function filmMeasured(bytes: Uint8Array): FilmMeasured {
  const walk: Walk = { bytes, left: BOXES_READ_AT_MOST, said: [] }
  const top = boxesIn(walk, 0, bytes.length)
  const place = (name: string): number => top.findIndex((box) => box.name === name)
  const tracks = inside(walk, named(top, 'moov'))
    .filter((box) => box.name === 'trak')
    .map((track) => {
      const parts = inside(walk, track)
      const media = inside(walk, named(parts, 'mdia'))
      const handler = named(media, 'hdlr')
      return { parts, media, kind: handler ? letters(bytes, handler.from + 8) : '' }
    })
  const drawn = tracks.find((track) => track.kind === 'vide')
  const film = drawn ? picturesRead(walk, drawn.parts, drawn.media) : NO_PICTURES
  const step = film.stepRuns[0]?.step ?? 0
  const even = film.timeScale !== null && step > 0 && film.stepRuns.every((run) => run.step === step)
  const shared = even ? common(film.timeScale!, step) : 1
  return {
    top: top.map((box) => (box.cut ? `${box.name}, cut` : box.name)),
    said: walk.said,
    moov: place('moov') >= 0,
    moovBeforeMdat: place('moov') >= 0 && place('moov') < place('mdat'),
    tracks: tracks.length,
    soundTracks: tracks.filter((track) => track.kind === 'soun').length,
    ...film,
    pictures: film.stepRuns.reduce((sum, run) => sum + run.pictures, 0),
    rate: even ? { pictures: film.timeScale! / shared, seconds: step / shared } : null,
  }
}

/**
 * What of the kind that a slide takes does not hold of a film, a short name each; none where it is of the kind:
 * H.264 in the entry avc1, the profile Baseline, Main or High and the same in the box and in the parameter set,
 * 4:2:0 at eight bits, both sides even and the same in the entry and in the head of the track, a head (moov),
 * every picture as long as every other, and a whole number of pictures a second from 1 to 60.
 */
export function notOfSlideKind(film: FilmMeasured): string[] {
  if (!film.moov) return ['moov']
  const faults: string[] = []
  const pixels = film.inParameterSet
  if (film.entry !== 'avc1') faults.push('entry')
  else if (!pixels || ![66, 77, 100].includes(pixels.profile) || pixels.profile !== film.inAvcC?.profile) faults.push('profile')
  if (film.entry === 'avc1' && pixels) {
    if (pixels.chroma !== 1) faults.push('chroma')
    if (pixels.lumaBits !== 8 || pixels.chromaBits !== 8) faults.push('bits')
  }
  const { entrySides: drawn, trackSides: shown } = film
  if (!drawn || !shown || drawn.width % 2 !== 0 || drawn.height % 2 !== 0 || drawn.width !== shown.width || drawn.height !== shown.height) faults.push('sides')
  if (new Set(film.stepRuns.map((run) => run.step)).size !== 1) faults.push('steps')
  else if (!film.rate || film.rate.seconds !== 1 || film.rate.pictures < 1 || film.rate.pictures > 60) faults.push('rate')
  return faults
}

/** A film up to its pictures: every byte before the box mdat with the eight bytes of its head, then what stands behind the box. */
export function headOfFilm(bytes: Uint8Array): Uint8Array {
  const pictures = named(boxesIn({ bytes, left: BOXES_READ_AT_MOST, said: [] }, 0, bytes.length), 'mdat')
  return pictures ? Uint8Array.from([...bytes.subarray(0, pictures.at + 8), ...bytes.subarray(pictures.to)]) : bytes
}

/** The head of a film that a browser wrote, as it is kept beside the rows: who wrote it, what the film was, and the bytes. */
export interface KeptHead {
  browser: string
  width: number
  height: number
  pictures: number
  head: Uint8Array
}

/** A kept head as text: a first line of the browser, the sides and the count of pictures; under it the bytes in hex, 32 a line. */
export function keptHeadAsText({ browser, width, height, pictures, head }: KeptHead): string {
  const hex = Array.from(head, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${[`${browser}, ${width} x ${height}, ${pictures} pictures`, ...(hex.match(/.{1,64}/g) ?? [])].join('\n')}\n`
}

export function keptHeadOfText(text: string): KeptHead {
  const [first = '', ...lines] = text.split('\n')
  const [, browser = '', width, height, pictures] = first.match(/^(.*), (\d+) x (\d+), (\d+) pictures$/) ?? []
  return { browser, width: Number(width), height: Number(height), pictures: Number(pictures), head: Uint8Array.from(lines.join('').match(/../g) ?? [], (pair) => Number.parseInt(pair, 16)) }
}
