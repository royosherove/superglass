import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HAND_WAIT_MS, REPORT_WAIT_MS, SEEN_HOLDS_MS, SETTLE_MS, UI_ACTION_TYPES } from '../src/api/view'
import type { ViewState } from '../src/api/view'
import { createDocument } from '../src/model/defaults'
import { followedAfter, startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage, PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'
import { createViewAnswers, keptReportStays, NO_PAGE_SAID } from './viewReach'

/** What a view command is told back: the numbered request, the page's word, the report that is kept (docs/api.md, "The view"). */

const shows = (seen: boolean): ViewState => ({ ...PAGE_SHOWS, seen }) as ViewState

describe('the answers a numbered request waits for', () => {
  it('is the word of the first page a person is looking at', async () => {
    const answers = createViewAnswers(1000)
    const request = answers.number()
    const answer = answers.answer(request, 2)
    answers.heard(request, { view: shows(true), did: ['done'] })
    expect(await answer).toEqual({ view: shows(true), did: ['done'] })
  })

  it('waits past a page nobody looks at, and takes its word once every page has answered', async () => {
    const answers = createViewAnswers(1000)
    const request = answers.number()
    let settled = false
    const answer = answers.answer(request, 2).then((said) => {
      settled = true
      return said
    })
    answers.heard(request, { view: shows(false), did: ['done'] })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(settled).toBe(false)
    answers.heard(request, { view: shows(false), did: ['nothing to do'] })
    expect((await answer)?.did).toEqual(['nothing to do'])
  })

  it('gives up with the last word that came, or with none, after its wait', async () => {
    const answers = createViewAnswers(30)
    const unseen = answers.number()
    const waited = answers.answer(unseen, 2)
    answers.heard(unseen, { view: shows(false), did: ['done'] })
    expect((await waited)?.did).toEqual(['done'])
    expect(await answers.answer(answers.number(), 1)).toBeNull()
  })

  it('answers at once where no page has the diagram open, and gives each request a number of its own', async () => {
    const answers = createViewAnswers(1000)
    expect(await answers.answer(answers.number(), 0)).toBeNull()
    expect(answers.number()).not.toBe(answers.number())
  })

  it('never gives up before a page has dropped a list for a busy hand: its wait is the sum of the page’s two', () => {
    expect(REPORT_WAIT_MS).toBe(HAND_WAIT_MS + SETTLE_MS + 700)
    expect(REPORT_WAIT_MS).toBeGreaterThan(HAND_WAIT_MS + SETTLE_MS)
  })
})

describe('the one report a server keeps for a diagram', () => {
  const at = '2026-11-26T18:00:00.000Z'
  const now = Date.parse(at)

  it('is not replaced by a page nobody looks at while a page that is looked at reported a moment ago', () => {
    expect(keptReportStays({ view: shows(true), at, by: 'browser-a' }, shows(false), 'browser-b', now + 2000)).toBe(true)
  })

  it('is replaced by the same page, by a page that is looked at, after the hold, and by a page of a build that says nothing of it', () => {
    const kept = { view: shows(true), at, by: 'browser-a' }
    expect(keptReportStays(kept, shows(false), 'browser-a', now + 2000)).toBe(false)
    expect(keptReportStays(kept, shows(true), 'browser-b', now + 2000)).toBe(false)
    expect(keptReportStays(kept, shows(false), 'browser-b', now + SEEN_HOLDS_MS)).toBe(false)
    const { seen: _seen, ...older } = shows(true)
    expect(keptReportStays(kept, older as ViewState, 'browser-b', now + 2000)).toBe(false)
    expect(keptReportStays(undefined, shows(false), 'browser-b', now)).toBe(false)
  })
})

describe('POST /api/diagrams/:id/ui with "report": true', () => {
  let root: string
  let running: RunningServer
  const post = async (body: unknown): Promise<{ status: number; body: any }> => {
    const response = await fetch(`${running.url}/api/diagrams/reach/ui`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json() }
  }

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'arch3d-view-reach-'))
    const appDir = path.join(root, 'app')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
    running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
    await fetch(`${running.url}/api/diagrams`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Reach', id: 'reach', ops: [{ op: 'addLayer', name: 'Data' }, { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Data' }, { op: 'addShape', concept: 'service', label: 'Orders' }] }),
    })
  })

  afterAll(async () => {
    await running.close()
    await rm(root, { recursive: true, force: true })
  })

  it('is answered as today, at once, where nobody has the diagram open', async () => {
    const plain = await post({ actions: [{ type: 'view', zoom: 'in' }] })
    const asked = await post({ actions: [{ type: 'view', zoom: 'in' }], report: true })
    expect(asked.body).toEqual(plain.body)
    expect(asked.body.tabs).toBe(0)
  })

  it('is answered as today, at once, where the page is of a build that does not answer', async () => {
    const page = await follow(running.url, 'reach', 'browser-older1')
    const started = Date.now()
    const asked = await post({ actions: [{ type: 'view', zoom: 'in' }], report: true })
    expect(Date.now() - started).toBeLessThan(HAND_WAIT_MS)
    expect(Object.keys(asked.body).sort()).toEqual(['actions', 'id', 'revision', 'tabs'])
    page.close()
  })

  it('waits for the page’s word and gives what it did, what it shows and what the person now sees', async () => {
    const page = await answeringPage(running.url, 'reach')
    const [asked, taken] = await Promise.all([post({ actions: [{ type: 'view', mode: '3d' }, { type: 'focusLayers', hide: ['Data'] }], report: true }), page.takes((actions) => actions.map((_, i) => (i === 0 ? 'done' : 'nothing to do')))])
    expect(taken.request).toBeTypeOf('number')
    expect(asked.body.did).toEqual(['done', 'nothing to do'])
    expect(asked.body.view).toMatchObject({ viewMode: '3d', zoom: 85, viewpoint: 'iso', hand: 'free' })
    expect(asked.body.text).toContain('Zoom 85 %, from iso.')
    expect(asked.body.sees).toBe('The person now sees: the 3D view, from iso, at 85 %, 2 of 5 shapes in the window.')
    page.close()
  })

  it('GET says whose view its text is where two pages have the diagram open, and nothing of it for one', async () => {
    const said = async (): Promise<{ text: string; tabs: number }> => (await (await fetch(`${running.url}/api/diagrams/reach/ui`)).json()) as { text: string; tabs: number }
    const first = await answeringPage(running.url, 'reach')
    await Promise.all([post({ actions: [{ type: 'view', pan: 'left' }], report: true }), first.takes()])
    expect((await said()).text).not.toContain('pages have it open')
    const second = await answeringPage(running.url, 'reach')
    await Promise.all([post({ actions: [{ type: 'view', pan: 'left' }], report: true }), first.takes(), second.takes()])
    const both = await said()
    expect(both.tabs).toBe(2)
    expect(both.text.endsWith('\n2 pages have it open and each obeys a view command; this is the one that answered last.')).toBe(true)
    first.close()
    second.close()
  })

  it('sends a request with no "report" on with no number, and answers it as today', async () => {
    const page = await answeringPage(running.url, 'reach')
    const [asked, taken] = await Promise.all([post({ actions: [{ type: 'view', pan: 'left' }] }), page.takes()])
    expect(taken.request).toBeUndefined()
    expect(Object.keys(asked.body).sort()).toEqual(['actions', 'id', 'revision', 'tabs'])
    page.close()
  })

  it('refuses a zoom out of range with the range, lists the fields of the two actions, and has eleven action types', async () => {
    expect((await post({ actions: [{ type: 'view', zoom: 9000 }] })).body.error).toMatch(/"zoom" must be "in" or "out" .* or a percent from 5 to 800 .*, not 9000/)
    expect((await post({ actions: [{ type: 'view', tilt: 3 }] })).body.error).toContain('Fields here: "mode", "preset", "fit", "layers", "keepZoom", "saved", "zoom", "pan", "evenPresenting".')
    expect((await post({ actions: [{ type: 'focusLayers', dim: [] }] })).body.error).toContain('Fields here: "layers", "hide", "evenPresenting".')
    expect(UI_ACTION_TYPES).toHaveLength(11)
  })

  it('names every action type where a request holds no action, and passes the action of the data flow on with its names as they were written', async () => {
    const none = await post({ nothing: true })
    expect(none.status).toBe(400)
    expect(none.body.error).toBe(`Send { "actions": [ { "type": "showOnly", "shapes": ["n1", "n2"] }, … ] }. Actions: ${UI_ACTION_TYPES.join(', ')}.`)
    expect(none.body.error).toContain('factory, playback, flow.')
    const flow = { type: 'flow', do: 'play', only: ['Rider [Person]', ' nobody here '] }
    const sent = await post({ actions: [flow] })
    expect(sent.status).toBe(200)
    expect(sent.body.actions).toEqual([flow])
    const refused = await post({ actions: [{ type: 'flow', do: 'stop', only: ['Rider'] }] })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('actions[0] (flow): "stop" shows every colour again: send "only" empty or leave it out.')
  })

  it('says so where no page said what it did in time', () => {
    expect(NO_PAGE_SAID).toBe('No page said what it did within 4.5 s: it may be behind another window, or still at work.')
  })
})

describe('a list of view actions held against the run it asks of', () => {
  it('holds a list with no playback action against no run', () => {
    expect(followedAfter(createDocument('Plain'), [{ type: 'showAll' }], undefined)).toBeUndefined()
  })
})
