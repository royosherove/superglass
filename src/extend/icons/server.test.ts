import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../../../server/app'
import type { RunningServer } from '../../../server/app'
import { isShapeTheme } from '../../art/registry'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { DRAWABLE } from '../../art/testing/setSizes'
import blueprint from './examples/blueprint.superglass-ext.json'

/**
 * The server's process takes icon sets in: a server on a
 * free port against a throwaway workspace, asked over HTTP as a tool and the command line ask it. What it
 * answers of a set is what a tab shows: the catalogue lists an added set, a drawing can be put in it, and a
 * shape added to a drawing of the set names the set, also while the set is switched off.
 */

const SET = 'x-blueprint'
const PAPER = '#0b3d91'

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-icon-sets-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'inbox', id: 'in' }] })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function call(method: string, pathname: string, body?: unknown, label = 'cli'): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, {
    method,
    headers: { 'X-Superglass-Client': label, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

const ops = (...list: unknown[]) => call('POST', '/api/diagrams/flow/ops', { ops: list }, 'mcp')
const themes = async (): Promise<string[]> => ((await call('GET', '/api/catalogue')).body.themes as { id: string }[]).map((theme) => theme.id)
const shape = async (id: string) => (await call('GET', '/api/diagrams/flow')).body.document.nodes[id]

describe('icon sets in the server\'s process', () => {
  it('knows a set from the moment a person added it: the catalogue lists it, a script puts a drawing in it, and a new shape is the set\'s', async () => {
    // Offered by an agent: kept, and taken in nowhere.
    expect((await call('PUT', `/api/extensions/${SET}`, blueprint, 'mcp')).body.what).toBe('offered')
    expect(isShapeTheme(SET)).toBe(false)
    expect(await themes()).not.toContain(SET)
    const refused = await ops({ op: 'setSettings', shapeTheme: SET })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain('The shape theme "Blueprint" is offered and not added yet: the person adds it with the button on its card.')

    // Added by the person: the next request finds the set.
    expect((await call('POST', `/api/extensions/${SET}/state`, { accepted: true })).body.what).toBe('accepted')
    expect(await themes()).toEqual([...SHIPPED_SETS.map((set) => set.id), SET, 'classic'])

    const set = await ops({ op: 'setSettings', shapeTheme: SET }, { op: 'addShape', concept: 'queue', id: 'q' })
    expect(set.status).toBe(200)
    expect(set.body.summary.shapeTheme).toBe(SET)
    expect(await shape('in')).toMatchObject({ kind: 'art', art: `${SET}/inbox`, style: { fill: PAPER } })
    expect(await shape('q')).toMatchObject({ kind: 'art', art: `${SET}/queue`, style: { fill: PAPER } })
  })

  it('answers a try on a diagram with the card\'s sentence and what the set would show there, and keeps nothing', async () => {
    const tried = await call('PUT', '/api/extensions/x-try?try=1&diagram=flow', { ...blueprint, id: 'x-try' }, 'mcp')
    expect(tried.status).toBe(200)
    expect(tried.body.says).toBe('It adds an icon set: 12 pictures of its own, its grammar for the rest. It changes no drawing until you choose it.')
    expect(tried.body.shows[0]).toMatch(new RegExp(`^12 of ${DRAWABLE} concepts drawn by hand: .*; the grammar draws ${DRAWABLE - 12}\\.$`))
    // The inbox and the queue of this drawing are none of the twelve concepts the example drew by hand.
    expect(tried.body.shows[1]).toContain('Of the 2 concept shapes of this diagram, 0 would show a picture drawn by hand, 2 a picture from the grammar.')
    expect((await call('GET', '/api/extensions/x-try')).status).toBe(404)
  })

  it('keeps a switched-off set known: a shape added meanwhile names the set and is the set\'s in size and colour', async () => {
    expect((await call('POST', `/api/extensions/${SET}/state`, { on: false })).body.what).toBe('off')
    expect(await themes()).not.toContain(SET)
    const whole = await shape('q')

    expect((await ops({ op: 'addShape', concept: 'queue', id: 'q2' })).status).toBe(200)
    const added = await shape('q2')
    expect(added).toMatchObject({ kind: 'art', art: `${SET}/queue`, size: whole.size, style: { fill: PAPER } })

    expect((await call('POST', `/api/extensions/${SET}/state`, { on: true })).body.what).toBe('on')
    expect(await themes()).toContain(SET)
  })

  it('carries the papers a set had: after its paper changed, a script\'s step to another theme never paints that theme with the old paper', async () => {
    const green = { ...blueprint, content: { ...blueprint.content, grammar: { ...blueprint.content.grammar, paper: '#0b6b3a' } } }
    expect((await call('PUT', `/api/extensions/${SET}`, green, 'mcp')).body.what).toBe('changed')
    expect((await call('GET', `/api/extensions/${SET}`)).body.remembered).toEqual({ papers: [PAPER] })
    // The queue is drawn by the grammar and still wears the blue; Notation's own colour is what it takes.
    expect((await shape('q')).style.fill).toBe(PAPER)
    const own = (await call('GET', '/api/catalogue?theme=notation')).body
    expect((await ops({ op: 'setSettings', shapeTheme: 'notation' })).status).toBe(200)
    const queue = await shape('q')
    expect(queue.art).toBe('notation/queue')
    expect(queue.style.fill).not.toBe(PAPER)
    expect(own.themes.map((theme: { id: string }) => theme.id)).toContain(SET)
  })
})
