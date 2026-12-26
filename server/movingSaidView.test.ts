import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'
import { PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'

/**
 * The fourth switch of a page, as the server says it from the report that a page put: the field cleaned, and
 * last in the line of the switches whether the page lets its dashes and glows move; where the report says that
 * every line stands, that first and no cause of it. A value that is none is left out and never refused.
 */

let root: string
let running: RunningServer

const HEAD = 'Switches of the page: '
const THREE = { theme: 'light', waits: false, spotlight: true }
const THREE_SAID = 'the page is light; the signs for waiting work are hidden; the spotlight while presenting is on'
const STILL = 'every moving dash and pulsing glow of the page holds still now'
/** Hidden marks, each made from its number: a turn of direction, a blank of no width, an escape. */
const MARKS = String.fromCodePoint(0x202e, 0x200b, 0x1b)
const ui = (id: string): string => `${running.url}/api/diagrams/${id}/ui`
/** A page of `client` puts what it shows; the status of the answer. */
const puts = async (id: string, client: string, switches: unknown): Promise<number> => {
  const response = await fetch(ui(id), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': client }, body: JSON.stringify({ view: { ...PAGE_SHOWS, appMode: 'factory', switches } }) })
  await response.text()
  return response.status
}
/** What the server says of the view of a diagram: the field as it keeps it, and the lines of the switches in its text. */
const said = async (id: string): Promise<{ switches: unknown; lines: string[]; text: string }> => {
  const body = (await (await fetch(ui(id))).json()) as { view: { switches?: unknown } | null; text: string }
  return { switches: body.view?.switches, lines: body.text.split('\n').filter((line) => line.startsWith(HEAD)), text: body.text }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'moving-said-view-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  for (const name of ['Saltern', 'Cooperage']) {
    const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, id: name.toLowerCase(), ops: [{ op: 'addShape', id: 'vat', concept: 'service', label: 'Vat' }] }) })
    expect(made.ok).toBe(true)
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the fourth switch, as the server says it from the report of a page', () => {
  it.each([
    [true, 'the page lets dashes and glows move'],
    [false, 'the page holds dashes and glows still'],
  ])('keeps moving %s in the field and says it last in the line', async (moving, stands) => {
    const page = await follow(running.url, 'saltern', 'browser-mvsaid1')
    expect(await puts('saltern', 'browser-mvsaid1', { ...THREE, moving })).toBe(200)
    const { switches, lines } = await said('saltern')
    expect(switches).toEqual({ ...THREE, moving })
    expect(lines).toEqual([`${HEAD}${THREE_SAID}; ${stands}`])
    page.close()
  })

  it('keeps the word still and says first that every line stands, then the switch', async () => {
    const page = await follow(running.url, 'saltern', 'browser-mvsaid2')
    expect(await puts('saltern', 'browser-mvsaid2', { ...THREE, moving: true, still: true })).toBe(200)
    const { switches, lines } = await said('saltern')
    expect(switches).toEqual({ ...THREE, moving: true, still: true })
    expect(lines).toEqual([`${HEAD}${THREE_SAID}; ${STILL}, and without that the page lets dashes and glows move`])
    page.close()
  })

  it.each([
    ['a number', 31807, '3180'],
    ['a text', 'false', 'false'],
    ['a list', ['bulrush'], 'bulrush'],
    ['an object', { teasel: 1 }, 'teasel'],
    ['null', null, 'null'],
    ['a text of 60,000 letters', 'w'.repeat(60_000), 'www'],
    ['a text with hidden marks', `true${MARKS}yarrow`, 'yarrow'],
  ])('answers 200 to a report whose moving is %s, leaves it out, and no letter of it reaches the text', async (_title, value, letters) => {
    const page = await follow(running.url, 'cooperage', 'browser-mvsaid3')
    expect(await puts('cooperage', 'browser-mvsaid3', { ...THREE, moving: value, still: value })).toBe(200)
    const { switches, lines, text } = await said('cooperage')
    expect(switches).toEqual(THREE)
    expect(lines).toEqual([`${HEAD}${THREE_SAID}`])
    expect(text).not.toContain(letters)
    expect([...MARKS].filter((mark) => text.includes(mark))).toEqual([])
    page.close()
  })

  it('answers 200 to a field of 20,000 keys and to keys that bear the names of the prototype, and takes nothing from them', async () => {
    const page = await follow(running.url, 'cooperage', 'browser-mvsaid4')
    const many = Object.fromEntries(Array.from({ length: 20_000 }, (_, at) => [`still${at}`, true]))
    expect(await puts('cooperage', 'browser-mvsaid4', { ...many, moving: false })).toBe(200)
    expect((await said('cooperage')).switches).toEqual({ moving: false })
    const body = `{"view":${JSON.stringify({ ...PAGE_SHOWS, appMode: 'factory' }).slice(0, -1)},"switches":{"__proto__":{"moving":false,"still":true},"constructor":{"moving":true},"waits":true}}}`
    const response = await fetch(ui('cooperage'), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'browser-mvsaid4' }, body })
    await response.text()
    expect(response.status).toBe(200)
    const { switches, lines } = await said('cooperage')
    expect(switches).toEqual({ waits: true })
    expect(lines).toEqual([`${HEAD}the signs for waiting work are drawn`])
    page.close()
  })

  it('takes the report of a page of an older build as before: three words to the letter, and none', async () => {
    const page = await follow(running.url, 'saltern', 'browser-mvsaid5')
    expect(await puts('saltern', 'browser-mvsaid5', THREE)).toBe(200)
    expect(await said('saltern')).toMatchObject({ switches: THREE, lines: ['Switches of the page: the page is light; the signs for waiting work are hidden; the spotlight while presenting is on'] })
    expect(await puts('saltern', 'browser-mvsaid5', undefined)).toBe(200)
    const none = await said('saltern')
    expect([none.switches, none.lines]).toEqual([undefined, []])
    page.close()
  })

  it('says the page whose report it holds, where one of two pages on a drawing holds its lines', async () => {
    const [first, second] = [await follow(running.url, 'saltern', 'browser-mvsaid6'), await follow(running.url, 'saltern', 'browser-mvsaid7')]
    await puts('saltern', 'browser-mvsaid6', { ...THREE, moving: false })
    await puts('saltern', 'browser-mvsaid7', { ...THREE, moving: true })
    expect((await said('saltern')).lines).toEqual([`${HEAD}${THREE_SAID}; the page lets dashes and glows move`])
    await puts('saltern', 'browser-mvsaid6', { ...THREE, moving: false })
    expect((await said('saltern')).lines).toEqual([`${HEAD}${THREE_SAID}; the page holds dashes and glows still`])
    first.close()
    second.close()
  })
})
