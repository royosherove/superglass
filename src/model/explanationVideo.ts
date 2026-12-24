import { linkOf, videoIdOf, videoStartOf } from './explanationRead'
import type { Link } from './explanationRead'
import type { ExplanationBlock } from './types'

/**
 * The address of a video on YouTube, read and made. Pure. An explanation keeps of a video the eleven letters
 * that name it and the second it starts at, never an address: THE ONE READER of a pasted address
 * (`videoOfAddress`) takes those two out of it and drops the rest, and THE ONE MAKER (`videoLink`) writes the
 * only address the app ever opens for a video, from the letters and a constant. Nothing here asks any server.
 */

/** What an explanation keeps of a video's address. */
export type VideoNamed = Pick<Extract<ExplanationBlock, { block: 'video' }>, 'id' | 'start'>

/** Where a video is watched: the letters that name it follow. */
const WATCH = 'https://www.youtube.com/watch?v='

/** The page of a video by its place in the address: embedded, a short, a live one. */
const BY_PLACE = /^\/(?:embed|shorts|live)\/([^/]+)$/

/** The site's own pages: the page that plays a video names it in its query, once; the others by their place. */
function onTheSite(url: URL): string | null {
  if (url.pathname !== '/watch') return BY_PLACE.exec(url.pathname)?.[1] ?? null
  const named = url.searchParams.getAll('v')
  return named.length === 1 ? named[0] : null
}

/**
 * The hosts that name a video, each with where its address says the name: the site with "www", without and
 * with "m", its short host (the name is the whole path) and its host without cookies (embedded alone). A
 * closed list: a host is one of these to the letter, or the address is no video.
 */
const NAMED_BY_HOST: Readonly<Record<string, (url: URL) => string | null>> = {
  'www.youtube.com': onTheSite,
  'youtube.com': onTheSite,
  'm.youtube.com': onTheSite,
  'youtu.be': (url) => /^\/([^/]+)$/.exec(url.pathname)?.[1] ?? null,
  'www.youtube-nocookie.com': (url) => /^\/embed\/([^/]+)$/.exec(url.pathname)?.[1] ?? null,
}

/** A start as an address writes it: seconds ("90", "90s"), or hours, minutes and seconds ("1h2m3s", "2m"). */
const START = /^(?:(\d{1,5})h)?(?:(\d{1,5})m)?(?:(\d{1,6})s?)?$/

/** The second an address starts its video at ("t", else "start"), or null: none said, or none a video may start at. */
function startOf(query: URLSearchParams): number | null {
  const said = START.exec(query.get('t') ?? query.get('start') ?? '')
  if (!said) return null
  const [hours, minutes, seconds] = [said[1], said[2], said[3]].map((part) => Number(part ?? 0))
  return videoStartOf(hours * 3_600 + minutes * 60 + seconds)
}

/**
 * A pasted address as the video it names, or null. It never throws. An address a link may open (`linkOf`), by
 * https and its usual port, whose host is one of the closed list and whose letters are a video's eleven. Of
 * the address the letters and the start are kept and NOTHING ELSE: no list, no rider, no host.
 */
export function videoOfAddress(address: unknown): VideoNamed | null {
  const link = linkOf(address)
  if (!link) return null
  const url = new URL(link.href)
  if (url.protocol !== 'https:' || url.port !== '' || !Object.hasOwn(NAMED_BY_HOST, url.hostname)) return null
  const id = videoIdOf(NAMED_BY_HOST[url.hostname](url))
  if (id === null) return null
  const start = startOf(url.searchParams)
  return start === null ? { id } : { id, start }
}

/**
 * Where a video is opened, or null for letters that name none. THE ONE PLACE that makes an address from the
 * letters of a video: the letters are asked again here, and the address is one a link may open (`linkOf`).
 */
export function videoLink(video: VideoNamed): Link | null {
  const id = videoIdOf(video.id)
  if (id === null) return null
  const start = videoStartOf(video.start)
  return linkOf(`${WATCH}${id}${start === null ? '' : `&t=${start}s`}`)
}
