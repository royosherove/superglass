import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ROOM_POLICY } from '../../art/room/page'
import { bodyOf, marks } from '../block/blockTestkit'
import { framePage, framePolicy, ROOM_HASH } from './framePage'
import type { StageLaid } from './framePage'
import { TOKEN_META } from './loaderStates'

/** The hash of a script's text, as a policy names it. */
const hashOf = (script: string): string => `sha256-${createHash('sha256').update(script).digest('base64')}`

/** A made-up stage: a script that does nothing, with its hash. */
const stageOf = (script: string): StageLaid => ({ script, hash: hashOf(script), version: '0.0.0-row' })
const STAGE = stageOf(`void 0 // a made-up stage with marks of its own: < > & " ' \` and a tab${marks(0x09)}before a second line${marks(0x0a)}void 1`)

const [LESS, SLASH] = [marks(0x3c), marks(0x2f)]

/** A made-up token of a frame. */
const TOKEN = '0123456789abcdef'.repeat(2)

describe('the page of the frame that draws a diagram', () => {
  it('names in its policy the hash of the stage, the hash of the picture room and a picture as a data address, and nothing else', () => {
    expect(framePolicy(STAGE.hash)).toBe(`default-src 'none'; script-src '${STAGE.hash}' '${ROOM_HASH}'; img-src data:; base-uri 'none'; form-action 'none'`)
  })

  it('names the picture room by the hash of the room’s own policy', () => {
    expect(ROOM_HASH).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/)
    expect(ROOM_POLICY).toContain(`script-src '${ROOM_HASH}'`)
  })

  it('lays the text of the stage as the one script of the page, after the policy that names its hash and the token of the frame', () => {
    const page = framePage(STAGE, TOKEN)
    const { ownerDocument } = bodyOf('')
    ownerDocument.documentElement.innerHTML = page.replace('<!doctype html>', '')
    const scripts = [...ownerDocument.querySelectorAll('script')]
    const metas = [...ownerDocument.querySelectorAll('meta[http-equiv]')]
    expect(scripts.map((script) => script.textContent)).toEqual([STAGE.script])
    expect(hashOf(scripts[0].textContent)).toBe(STAGE.hash)
    expect(metas.map((meta) => [meta.getAttribute('http-equiv'), meta.getAttribute('content')])).toEqual([['Content-Security-Policy', framePolicy(STAGE.hash)]])
    expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf(STAGE.script))
    expect([...ownerDocument.querySelectorAll('meta[name]')].map((meta) => [meta.getAttribute('name'), meta.getAttribute('content')])).toEqual([[TOKEN_META, TOKEN]])
    expect([page.split(TOKEN).length - 1, page.indexOf(TOKEN) < page.indexOf(`${LESS}script`)]).toEqual([1, true])
    expect(ownerDocument.querySelectorAll('*').length).toBe(['html', 'head', 'meta', 'meta', 'meta', 'title', 'script', 'body'].length)
  })

  it.each([
    ['the end of a script element', `1${LESS}${SLASH}script >`],
    ['the end of a script element in capitals', `1${LESS}${SLASH}SCRIPT>`],
    ['the start of a comment', `1${LESS}!-- 2`],
  ])('refuses a text of the stage that holds %s', (_what, script) => {
    expect(() => framePage(stageOf(script), TOKEN)).toThrow(/script element/)
  })

  it.each([
    ['a carriage return', marks(0x0d)],
    ['a carriage return before a line feed', marks(0x0d, 0x0a)],
    ['a NUL', marks(0x00)],
  ])('refuses a text of the stage that holds %s, which a parser would change', (_what, mark) => {
    expect(() => framePage(stageOf(`void 0${mark}void 1`), TOKEN)).toThrow(/parser/)
  })

  it.each(['', 'sha256-abc', `${STAGE.hash}' 'unsafe-inline`, `${STAGE.hash}" x="`, STAGE.hash.replace('sha256', 'sha512')])('refuses "%s" as the hash of the stage', (hash) => {
    expect(() => framePage({ ...STAGE, hash }, TOKEN)).toThrow(/hash/)
  })

  it.each(['', TOKEN.slice(1), `${TOKEN}0`, TOKEN.toUpperCase(), `${TOKEN.slice(2)}${marks(0x22, 0x3e)}`, `${TOKEN.slice(1)}g`])('refuses "%s" as the token of a frame', (token) => {
    expect(() => framePage(STAGE, token)).toThrow(/token/)
  })
})
