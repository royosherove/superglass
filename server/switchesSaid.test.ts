import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'
import { PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'

/**
 * How the three switches of a page stand, as the server says them from the report that a page put: the field
 * cleaned, one line in the text, of the one page whose report the server holds. A report without the field, or
 * with the field in a form that is none, is taken as before and says no line.
 */

let root: string
let running: RunningServer

const HEAD = 'Switches of the page: '
/** Hidden marks, each made from its number: a turn of direction, a blank of no width, an escape. */
const MARKS = String.fromCodePoint(0x202e, 0x200b, 0x1b)
const ui = (id: string): string => `${running.url}/api/diagrams/${id}/ui`
/** A page of `client` puts what it shows; the status of the answer. */
const puts = async (id: string, client: string, shows: Record<string, unknown>): Promise<number> => {
  const response = await fetch(ui(id), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': client }, body: JSON.stringify({ view: { ...PAGE_SHOWS, ...shows } }) })
  await response.text()
  return response.status
}
/** What the server says of the view of a diagram: the field as it keeps it, and the lines of the switches in its text. */
const said = async (id: string): Promise<{ switches: unknown; lines: string[]; text: string }> => {
  const body = (await (await fetch(ui(id))).json()) as { view: { switches?: unknown } | null; text: string }
  return { switches: body.view?.switches, lines: body.text.split('\n').filter((line) => line.startsWith(HEAD)), text: body.text }
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'switches-said-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  for (const name of ['Foundry', 'Bindery']) {
    const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, id: name.toLowerCase(), ops: [{ op: 'addShape', id: 'bench', concept: 'service', label: 'Bench' }] }) })
    expect(made.ok).toBe(true)
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the view of a diagram, as the server says it from the report of a page', () => {
  it('says the three switches in the field and in one line of the text', async () => {
    const page = await follow(running.url, 'foundry', 'browser-swsaid1')
    expect(await puts('foundry', 'browser-swsaid1', { appMode: 'factory', switches: { theme: 'light', waits: false, spotlight: true } })).toBe(200)
    const { switches, lines } = await said('foundry')
    expect(switches).toEqual({ theme: 'light', waits: false, spotlight: true })
    expect(lines).toEqual([`${HEAD}the page is light; the signs for waiting work are hidden; the spotlight while presenting is on`])
    page.close()
  })

  it('says no line and no field for a page whose report has none, as a page of a build before the field', async () => {
    const page = await follow(running.url, 'bindery', 'browser-swsaid2')
    expect(await puts('bindery', 'browser-swsaid2', {})).toBe(200)
    const { switches, lines } = await said('bindery')
    expect([switches, lines]).toEqual([undefined, []])
    page.close()
  })

  it('says the switches of the one page whose report it holds, where two pages show one drawing', async () => {
    const [first, second] = [await follow(running.url, 'foundry', 'browser-swsaid3'), await follow(running.url, 'foundry', 'browser-swsaid4')]
    await puts('foundry', 'browser-swsaid3', { switches: { theme: 'dark', spotlight: false } })
    await puts('foundry', 'browser-swsaid4', { switches: { theme: 'light', spotlight: true } })
    expect((await said('foundry')).lines).toEqual([`${HEAD}the page is light; the spotlight while presenting is on`])
    await puts('foundry', 'browser-swsaid3', { switches: { theme: 'dark', spotlight: false } })
    expect((await said('foundry')).lines).toEqual([`${HEAD}the page is dark; the spotlight while presenting is off`])
    first.close()
    second.close()
  })

  it.each([
    ['a text', 'dark'],
    ['a number', 31],
    ['a list', [{ theme: 'dark' }]],
    ['an object of values that are none', { theme: `DARK${MARKS}quagga`, waits: 'yes', spotlight: 5, walls: true, plinth: 'q'.repeat(60_000) }],
  ])('takes a report whose field is %s as before, and says nothing of the field', async (_title, field) => {
    const page = await follow(running.url, 'bindery', 'browser-swsaid5')
    const plain = await puts('bindery', 'browser-swsaid5', {})
    const before = (await said('bindery')).text
    expect([plain, await puts('bindery', 'browser-swsaid5', { switches: field })]).toEqual([200, 200])
    const { switches, text } = await said('bindery')
    expect([switches, text]).toEqual([undefined, before])
    page.close()
  })

  it('keeps of a field that is right in part what is right, and no letter of the rest', async () => {
    const page = await follow(running.url, 'bindery', 'browser-swsaid6')
    await puts('bindery', 'browser-swsaid6', { switches: { theme: 'dark', waits: `on${MARKS}quagga`, vault: 'granite' } })
    const { switches, lines, text } = await said('bindery')
    expect([switches, lines]).toEqual([{ theme: 'dark' }, [`${HEAD}the page is dark`]])
    expect(text).not.toMatch(/quagga|vault|granite/)
    expect([...MARKS].filter((mark) => text.includes(mark))).toEqual([])
    page.close()
  })
})
