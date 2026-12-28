import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { HAND_WAIT_MS, REPORT_WAIT_MS, SEEN_HOLDS_MS, SETTLE_MS, UI_ACTION_TYPES } from '../src/api/view'
import type { ViewState } from '../src/api/view'
import { createDocument } from '../src/model/defaults'
import { placeInLine } from '../src/api/inTurn'
import { followedAfter, startServer } from './app'
import type { RunningServer } from './app'
import { answeringPage, PAGE_SHOWS } from './testing/answeringPage'
import { follow } from './testing/follow'
import { createViewAnswers, keptReportStays, NO_PAGE_SAID } from './viewReach'

/** What a view command is told back: the numbered request, the page's word, the report that is kept (docs/api.md, "The view"). */

const shows = (seen: boolean, more: Partial<ViewState> = {}): ViewState => ({ ...PAGE_SHOWS, ...more, seen }) as ViewState

/** A page's word for a slide that it did not turn. */
const NOT_TURNED = 'refused: No presentation runs on this tab, so no slide was turned.'

/** Lets an answer that has settled reach whoever waits for it, with no clock. */
const told = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

/** A numbered request of `pages` pages, and whether it has been answered yet. */
function asked(pages: number, wait = 1000) {
  const answers = createViewAnswers(wait)
  const request = answers.number()
  const state = { settled: false }
  const answer = answers.answer(request, pages).then((said) => {
    state.settled = true
    return said
  })
  return { heard: (view: ViewState, ...did: string[]) => answers.heard(request, { view, did }), answer, state }
}

describe('the answers a numbered request waits for', () => {
  it('a page that is looked at does it first: its word is given at once', async () => {
    const answers = createViewAnswers(1000)
    const request = answers.number()
    const answer = answers.answer(request, 2)
    answers.heard(request, { view: shows(true), did: ['done'] })
    expect(await answer).toEqual({ view: shows(true), did: ['done'] })
  })

  it('waits past a page nobody looks at, and once every page has answered gives the word of the one that did it', async () => {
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
    expect((await answer)?.did).toEqual(['done'])
  })

  it('of two pages the one that is looked at refuses first and the other does it after: the word of the one that did it', async () => {
    const two = asked(2)
    two.heard(shows(true), NOT_TURNED)
    two.heard(shows(false), 'done')
    expect((await two.answer)?.did).toEqual(['done'])
  })

  it('two pages that both did nothing: the word of the one that is looked at, once both have answered and not before', async () => {
    const two = asked(2)
    two.heard(shows(true), NOT_TURNED)
    await told()
    expect(two.state.settled).toBe(false)
    two.heard(shows(false), 'nothing to do')
    expect((await two.answer)?.did).toEqual([NOT_TURNED])
  })

  it('one presents and cannot turn its slide, the other is looked at and refuses: the word of the one that presents', async () => {
    const two = asked(2)
    const last = 'refused: This is the last slide.'
    two.heard(shows(true), NOT_TURNED)
    two.heard(shows(false, { presenting: true }), last)
    expect((await two.answer)?.did).toEqual([last])
  })

  it('a list of several actions did something when one of its words did', async () => {
    const two = asked(2)
    two.heard(shows(true), NOT_TURNED, 'nothing to do')
    two.heard(shows(false), 'nothing to do', 'waited then done')
    expect((await two.answer)?.did).toEqual(['nothing to do', 'waited then done'])
  })

  it('one page that refuses is answered at once', async () => {
    const one = asked(1)
    one.heard(shows(false), NOT_TURNED)
    await told()
    expect(one.state.settled).toBe(true)
    expect((await one.answer)?.did).toEqual([NOT_TURNED])
  })

  it('a second page that never answers holds a refusal until the wait is over, and no longer', async () => {
    vi.useFakeTimers()
    try {
      const two = asked(2, 1000)
      two.heard(shows(true), NOT_TURNED)
      await vi.advanceTimersByTimeAsync(999)
      expect(two.state.settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(two.state.settled).toBe(true)
      expect((await two.answer)?.did).toEqual([NOT_TURNED])
    } finally {
      vi.useRealTimers()
    }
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
    // By the clock: a real request, held against the time that a hand of the page is waited for.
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

  it('gives the word of the page that did what was asked where two have the diagram open, though the one that is looked at refused first', async () => {
    const rests = await answeringPage(running.url, 'reach', { client: 'browser-reach02' })
    const presents = await answeringPage(running.url, 'reach', { client: 'browser-reach03', shows: { seen: false, presenting: true } })
    const turned = 'done. Slide in hand: view 3 of 3, "Costs".'
    const asking = post({ actions: [{ type: 'factory', slide: 'next' }], report: true })
    await rests.takes(() => [NOT_TURNED])
    await presents.takes(() => [turned])
    const { body } = await asking
    expect(body.tabs).toBe(2)
    expect(body.did).toEqual([turned])
    expect(body.view).toMatchObject({ presenting: true, seen: false })
    expect(body.sees.endsWith(' 2 pages have it open and each obeys; this is the one that answered.')).toBe(true)
    rests.close()
    presents.close()
  })

  it('sends a request with no "report" on with no number, and answers it as today', async () => {
    const page = await answeringPage(running.url, 'reach')
    const [asked, taken] = await Promise.all([post({ actions: [{ type: 'view', pan: 'left' }] }), page.takes()])
    expect(taken.request).toBeUndefined()
    expect(Object.keys(asked.body).sort()).toEqual(['actions', 'id', 'revision', 'tabs'])
    page.close()
  })

  it('refuses a zoom out of range with the range, lists the fields of the two actions, and has thirteen action types', async () => {
    expect((await post({ actions: [{ type: 'view', zoom: 9000 }] })).body.error).toMatch(/"zoom" must be "in" or "out" .* or a percent from 5 to 800 .*, not 9000/)
    expect((await post({ actions: [{ type: 'view', tilt: 3 }] })).body.error).toContain('Fields here: "mode", "preset", "fit", "layers", "keepZoom", "saved", "pose", "zoom", "pan", "orbit", "projection", "phase", "theme", "waits", "spotlight", "moving", "evenPresenting".')
    expect((await post({ actions: [{ type: 'focusLayers', dim: [] }] })).body.error).toContain('Fields here: "layers", "hide", "show", "cut", "evenPresenting".')
    expect(UI_ACTION_TYPES).toHaveLength(16)
  })

  it('refuses a list with a fifth step round before the page hears any of it', async () => {
    const page = await answeringPage(running.url, 'reach')
    const step = { type: 'view', orbit: 'left' }
    const asked = await post({ actions: [step, step, step, step, step] })
    expect(asked.status).toBe(400)
    expect(asked.body.error).toContain('one request holds 4 of them at the most')
    // What the page takes next is the list of four: the refused one never reached it.
    const [four, taken] = await Promise.all([post({ actions: [step, step, step, step] }), page.takes()])
    expect(four.status).toBe(200)
    expect(taken.actions).toHaveLength(4)
    page.close()
  })

  it('names every action type where a request holds no action, and passes the action of the data flow on with its names as they were written', async () => {
    const none = await post({ nothing: true })
    expect(none.status).toBe(400)
    expect(none.body.error).toBe(`Send { "actions": [ { "type": "showOnly", "shapes": ["n1", "n2"] }, … ] }. Actions: ${UI_ACTION_TYPES.join(', ')}.`)
    expect(none.body.error).toContain('playback, breakpoint, flow, record.')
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
  it('holds a list with no playback action against no run, and takes no place in the line of runs for it', async () => {
    const takePlace = vi.fn(placeInLine)
    expect(await followedAfter(createDocument('Plain'), [{ type: 'showAll' }], undefined, takePlace)).toBeUndefined()
    expect(takePlace).not.toHaveBeenCalled()
  })
})
