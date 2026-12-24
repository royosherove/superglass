import { describe, expect, it } from 'vitest'
import { videoLink, videoOfAddress } from './explanationVideo'
import type { VideoNamed } from './explanationVideo'

/**
 * The address of a video as a person pastes it, and the one address the app makes. Every name of a video here
 * is made up: eleven letters that name nothing.
 */

const ID = 'k3_Zq-7Lm0p'
const OTHER = 'Tn5-_xR2wE8'
const of = (...codes: number[]): string => String.fromCharCode(...codes)
const AT = of(64)
const SITE = 'https://www.youtube.com'

/** A pasted address, and what is kept of it. */
const VIDEOS: ReadonlyArray<readonly [string, VideoNamed]> = [
  [`${SITE}/watch?v=${ID}`, { id: ID }],
  [`${SITE}/watch?v=${ID}&t=90`, { id: ID, start: 90 }],
  [`${SITE}/watch?v=${ID}&t=90s`, { id: ID, start: 90 }],
  [`${SITE}/watch?v=${ID}&t=1h2m3s`, { id: ID, start: 3_723 }],
  [`${SITE}/watch?t=2m&v=${ID}`, { id: ID, start: 120 }],
  [`https://youtube.com/watch?v=${ID}`, { id: ID }],
  [`https://youtube.com/watch?v=${ID}&start=12`, { id: ID, start: 12 }],
  [`https://m.youtube.com/watch?v=${ID}`, { id: ID }],
  [`https://m.youtube.com/watch?v=${ID}&start=45`, { id: ID, start: 45 }],
  [`https://youtu.be/${ID}`, { id: ID }],
  [`https://youtu.be/${ID}?t=15`, { id: ID, start: 15 }],
  [`${SITE}/embed/${ID}`, { id: ID }],
  [`${SITE}/embed/${ID}?start=30`, { id: ID, start: 30 }],
  [`https://www.youtube-nocookie.com/embed/${ID}`, { id: ID }],
  [`https://www.youtube-nocookie.com/embed/${ID}?start=7`, { id: ID, start: 7 }],
  [`${SITE}/shorts/${ID}`, { id: ID }],
  [`${SITE}/shorts/${ID}?t=5`, { id: ID, start: 5 }],
  [`${SITE}/live/${ID}`, { id: ID }],
  [`${SITE}/live/${ID}?t=86400`, { id: ID, start: 86_400 }],
  // A list and every other rider are dropped.
  [`${SITE}/watch?v=${ID}&list=PLmadeUp0001&index=3&pp=abc`, { id: ID }],
  [`https://youtu.be/${ID}?si=madeUp123&t=15&feature=shared`, { id: ID, start: 15 }],
  [`${SITE}/embed/${ID}?autoplay=1&start=30&playlist=${OTHER}`, { id: ID, start: 30 }],
  [`${SITE}/watch?v=${ID}#t=40`, { id: ID }],
  // Capitals in the scheme and the host are the parser's to spell; the usual port is no port.
  [`HTTPS://WWW.YouTube.COM/watch?v=${ID}`, { id: ID }],
  [`${SITE}:443/watch?v=${ID}`, { id: ID }],
  // The letters as the query spells them once its escapes are read.
  [`${SITE}/watch?v=${ID.slice(0, 10)}%70`, { id: ID }],
  // A start that no video may start at is dropped, and the video stays.
  ...['0', '86401', '-5', '1e3', 'soon', '1.5', '4000000'].map((t): [string, VideoNamed] => [`${SITE}/watch?v=${ID}&t=${t}`, { id: ID }]),
]

/** What names no video, each with why. */
const NONE: ReadonlyArray<readonly [string, unknown]> = [
  ['by http', `http://www.youtube.com/watch?v=${ID}`],
  ['a host in look-alike letters', `https://www.youtub${of(0x0435)}.com/watch?v=${ID}`],
  ['the true host as the first label of another host', `${SITE}.evil.example/watch?v=${ID}`],
  ['a host that ends as the true one does', `https://notyoutube.com/watch?v=${ID}`],
  ['a short host that ends as the true one does', `https://notyoutu.be/${ID}`],
  ['a name and a password before the host', `https://user:pw${AT}www.youtube.com/watch?v=${ID}`],
  ['the true host as a name before another host', `${SITE}${AT}evil.example/watch?v=${ID}`],
  ['the true address in the query of another', `https://evil.example/go?to=${SITE}/watch?v=${ID}`],
  ['the true address in the path of another', `https://evil.example/${SITE}/watch?v=${ID}`],
  ['a dot at the end of the host', `${SITE}./watch?v=${ID}`],
  ['another port', `${SITE}:8443/watch?v=${ID}`],
  ['capitals in the path', `${SITE}/WATCH?v=${ID}`],
  ['2,049 letters', `${SITE}/watch?v=${ID}&x=`.padEnd(2_049, 'a')],
  ['a line break inside', `${SITE}/watch?v=${ID.slice(0, 5)}\n${ID.slice(5)}`],
  ['a blank before it', ` ${SITE}/watch?v=${ID}`],
  ['ten letters', `${SITE}/watch?v=${ID.slice(0, 10)}`],
  ['twelve letters', `${SITE}/watch?v=${ID}x`],
  ['a letter that names no video', `${SITE}/watch?v=${ID.slice(0, 10)}!`],
  ['an escape in the path', `${SITE}/embed/${ID.slice(0, 10)}%70`],
  ['two names', `${SITE}/watch?v=${ID}&v=${OTHER}`],
  ['no name', `${SITE}/watch`],
  ['a list alone', `${SITE}/playlist?list=PLmadeUp0001`],
  ['a longer path on the short host', `https://youtu.be/${ID}/more`],
  ['the long form on the short host', `https://youtu.be/watch?v=${ID}`],
  ['the long form on the host without cookies', `https://www.youtube-nocookie.com/watch?v=${ID}`],
  ['another host of the same site', `https://music.youtube.com/watch?v=${ID}`],
  ['a longer path behind the letters', `${SITE}/embed/${ID}/x`],
  ['no scheme', `www.youtube.com/watch?v=${ID}`],
  ['the letters alone', ID],
  ['a number', 7],
  ['nothing', null],
  ['a list', [`${SITE}/watch?v=${ID}`]],
]

describe('a pasted address as the video it names', () => {
  it('keeps the eleven letters and the start, and nothing else of the address', () => {
    expect(VIDEOS.length + NONE.length).toBeGreaterThanOrEqual(60)
    for (const [address, video] of VIDEOS) {
      const read = videoOfAddress(address)
      expect(read, address).toEqual(video)
      expect(Object.keys(read ?? {}), address).toEqual(video.start === undefined ? ['id'] : ['id', 'start'])
    }
  })

  it('is nothing where the address is no video of the closed list of hosts and forms', () => {
    expect((NONE[12][1] as string).length).toBe(2_049)
    for (const [why, address] of NONE) expect(videoOfAddress(address), why).toBeNull()
  })
})

describe('the one address the app makes for a video', () => {
  it('is the page that plays it, from the letters and the start alone', () => {
    expect(videoLink({ id: ID })).toEqual({ href: `${SITE}/watch?v=${ID}`, host: 'www.youtube.com' })
    expect(videoLink({ id: ID, start: 90 })).toEqual({ href: `${SITE}/watch?v=${ID}&t=90s`, host: 'www.youtube.com' })
  })

  it('reads back as the video it was made from', () => {
    for (const [, video] of VIDEOS) expect(videoOfAddress(videoLink(video)?.href)).toEqual(video)
  })

  it('is none for letters that name no video, and has no start where the start is none', () => {
    for (const id of [ID.slice(0, 10), `${ID}x`, `${ID.slice(0, 5)}/${ID.slice(6)}`, `${ID.slice(0, 4)}&list=x`, `${ID}\n`, '']) expect(videoLink({ id }), id).toBeNull()
    for (const start of [0, -0, 1.5, 86_401, Number.NaN, Number.POSITIVE_INFINITY]) expect(videoLink({ id: ID, start })?.href, String(start)).toBe(`${SITE}/watch?v=${ID}`)
  })
})
