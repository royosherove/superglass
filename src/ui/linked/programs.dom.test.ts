// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { healthNameWritten } from '../../api/wire.mjs'
import { createDocument, createNode } from '../../model/defaults'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { shutdownPersistence } from '../../persistence'
import { recordToasts } from '../../persistence/testing/app'
import { applyUiAction, showDiagram } from '../../remote/uiActions'
import { openDiagramOf } from '../../scene/diagramTransition'
import { showWay } from '../../scene/diagramWay'
import { addressesAreAskedBy, linksAreFollowedBy } from '../../scene/linkFollower'
import { useDoc } from '../../store/docStore'
import { openLinkOf } from '../docTabs/linked'
import { freshPage, settled, tabNames } from '../docTabs/testkit'
import { useLinkedQuestion } from './ask'
import { checkIsDue, DAY_MS } from './checkDue'
import { useForgetQuestion } from './forget'
import { useKeptList } from './keptCopies'
import { setYes } from './standingYes'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/workspaceFolder', () => ({ workspaceFolder: vi.fn(async () => '/home/me/diagrams') }))

/**
 * THE ROADS A PROGRAM DRIVES. A Diagram shape that links to an address of the web is asked about at a person's
 * own press alone (./goInside.ts). Everything else that goes into diagrams calls `openDiagramOf` or stands on
 * it: a view action of a program (the MCP tool sends that one), showing a diagram by its id, the way to a
 * diagram that a film, a run and a reload walk. On each of them such a shape opens nothing, asks nothing and
 * sends nothing, also where the person said yes to checks of its address and a check is due.
 */

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'

const asked = vi.fn()
/** The page's server: asked who it is, it names itself and the folder that it serves. */
const fetched = vi.fn(async (_url: string) => ({ ok: true, status: 200, json: async () => ({ ok: true, name: healthNameWritten(), workspace: '/home/me/diagrams' }) }) as Response)
let toasts: ReturnType<typeof recordToasts>

beforeEach(async () => {
  freshPage()
  // The person said yes to checks of the address two days ago: a press to go inside would send one now.
  await setYes(ADDRESS, true, Date.now() - 2 * DAY_MS)
  toasts = recordToasts()
  asked.mockClear()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
  // As the commands say it when the app loads: the tabs follow a link, and the question is asked by whoever asks.
  linksAreFollowedBy(openLinkOf)
  addressesAreAskedBy(asked)
  const doc = createDocument('Home')
  doc.nodes.sheet = { ...createNode({ layerId: doc.layers[0].id, id: 'sheet', concept: LINKED_DIAGRAM_CONCEPT }), linkedDiagram: ADDRESS }
  useDoc.getState().setDocument(doc)
})

afterEach(() => {
  vi.unstubAllGlobals()
  shutdownPersistence()
  toasts.stop()
})

/** Nothing was asked of a person, nothing was sent, nothing was said, and the tabs are as they were. */
async function nothingHappened(tabsBefore: string[]): Promise<void> {
  await settled()
  expect(asked).not.toHaveBeenCalled()
  expect(useLinkedQuestion.getState().asked).toBeNull()
  expect(useForgetQuestion.getState().asked).toBeNull()
  expect(useKeptList.getState().list).toBeNull()
  expect(fetched).not.toHaveBeenCalled()
  expect(toasts.messages()).toEqual([])
  expect(tabNames()).toEqual(tabsBefore)
  expect(useDoc.getState().doc.name).toBe('Home')
}

describe('a Diagram shape that links to an address of the web, on the roads a program drives', () => {
  it('has a check of its address due at every row here: the yes stands, its day has gone by, and the page’s server says who it is when it is asked', async () => {
    expect(await checkIsDue(ADDRESS, Date.now())).toBe(true)
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/health'])
  })
  it('going into it, as whoever makes a diagram inside a shape does: nothing', async () => {
    const before = tabNames()
    expect(await openDiagramOf('sheet')).toBe(false)
    await nothingHappened(before)
    expect(useDoc.getState().doc.nodes.sheet.explodesTo).toBeUndefined()
  })

  it('going into it, as a film, a run and a view do that make nothing: nothing', async () => {
    const before = tabNames()
    expect(await openDiagramOf('sheet', { create: false })).toBe(false)
    await nothingHappened(before)
  })

  it('the view action of a program, which the MCP tool sends: nothing', async () => {
    const before = tabNames()
    await applyUiAction({ type: 'openDiagram', shape: 'sheet' })
    await nothingHappened(before)
  })

  it('a diagram of ten such shapes that nobody pressed, each gone into by a program: nothing', async () => {
    const doc = createDocument('Home')
    for (let n = 0; n < 10; n++) {
      doc.nodes[`sheet${n}`] = { ...createNode({ layerId: doc.layers[0].id, id: `sheet${n}`, concept: LINKED_DIAGRAM_CONCEPT }), linkedDiagram: `https://diagrams.example/team/${n}.superglass.json` }
    }
    useDoc.getState().setDocument(doc)
    const before = tabNames()
    for (let n = 0; n < 10; n++) {
      await openDiagramOf(`sheet${n}`, { create: false })
      await applyUiAction({ type: 'openDiagram', shape: `sheet${n}` })
    }
    await nothingHappened(before)
  })

  it('showing a diagram by its id: nothing', async () => {
    const before = tabNames()
    await showDiagram(null)
    await showDiagram('d_none')
    await nothingHappened(before)
  })

  it('the way to a diagram, which a reload walks: nothing', async () => {
    const before = tabNames()
    expect(await showWay(['sheet'])).toBe(false)
    await nothingHappened(before)
  })
})
