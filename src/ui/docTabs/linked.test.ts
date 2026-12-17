// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { LINK_SAYS, placeOfLink } from '../../model/linkedDiagram'
import { TECH } from '../../name.mjs'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { diagram, recordToasts } from '../../persistence/testing/app'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useDoc } from '../../store/docStore'
import { readWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { openLinkOf, showInTab } from './linked'
import { landNext } from './openTabs'
import { useDocTabs } from './store'
import { bringToFront } from './swap'
import { freshPage, keyOf, open, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/openDiagram', () => ({ openDiagramOfWorkspace: vi.fn() }))
vi.mock('../linkedDiagram/workspaceNames', () => ({ readWorkspaceNames: vi.fn() }))
vi.mock('./swap', async (original) => ({ ...(await original<typeof import('./swap')>()), bringToFront: vi.fn(async () => true) }))

const PAYMENTS = { linkedDiagram: 'payments.superglass.json' }
/** The ending of a drawing's file that is read and not written: only a file that is there can have it. */
const OTHER = TECH.drawing.read.find((end) => end !== TECH.drawing.written) ?? TECH.drawing.written
let toasts: ReturnType<typeof recordToasts>

/** A diagram in a tab of its own beside the one in front, as "New tab" makes one. */
function openBeside(name: string): void {
  landNext('tab')
  open(diagram(name))
}

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
  vi.mocked(readWorkspaceNames).mockReset().mockResolvedValue(new Map([['payments', 'Payments']]))
  // The workspace's diagram takes the stage, as the link to the server puts it there.
  vi.mocked(openDiagramOfWorkspace).mockReset().mockImplementation(async () => {
    open(diagram('Payments'))
    return true
  })
  vi.mocked(bringToFront).mockClear()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
})

describe('following the link of a Diagram shape', () => {
  it('opens the linked diagram in a new tab, in front, and the tab a person came from stays beside it', async () => {
    const cameFrom = useDoc.getState().doc.name
    await openLinkOf(PAYMENTS)
    await settled()
    expect(vi.mocked(openDiagramOfWorkspace).mock.calls).toEqual([['payments']])
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual([])
  })

  it('opens the diagram that a link of the ending that is not written names', async () => {
    await openLinkOf({ linkedDiagram: `payments${OTHER}` })
    await settled()
    expect(vi.mocked(openDiagramOfWorkspace).mock.calls).toEqual([['payments']])
    expect(toasts.messages()).toEqual([])
  })

  it('brings the tab that is open for it to the front, and opens no second one', async () => {
    openBeside('Payments')
    openBeside('Other')
    await settled()
    const key = keyOf('Payments')
    useDocTabs.setState((tabs) => ({ kept: { ...tabs.kept, [key]: { ...tabs.kept[key], workspace: 'payments' } } }))
    await openLinkOf(PAYMENTS)
    expect(vi.mocked(bringToFront).mock.calls).toEqual([[key]])
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
  })

  it(`opens nothing where ${MAX_TABS} tabs are open and none is its own, and says what "New tab" says then`, async () => {
    for (let n = 2; n <= MAX_TABS; n++) openBeside(`Diagram ${n}`)
    await settled()
    const before = tabNames()
    await openLinkOf(PAYMENTS)
    expect(toasts.messages()).toEqual([`${WHY_NOT.full}.`])
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
    expect(tabNames()).toEqual(before)
  })

  it('says that the shape has no link yet, and asks nobody', async () => {
    await openLinkOf({})
    expect(toasts.messages()).toEqual([LINK_SAYS.none])
    expect(vi.mocked(readWorkspaceNames)).not.toHaveBeenCalled()
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
  })

  it.each(['../secret.superglass.json', '/etc/passwd', 'C:\\x', 'a/../../b'])('refuses %s in one sentence before the workspace is asked anything', async (link) => {
    const refused = placeOfLink(link)
    await openLinkOf({ linkedDiagram: link })
    expect(toasts.messages()).toEqual([refused.kind === 'refused' && refused.why])
    expect(vi.mocked(readWorkspaceNames)).not.toHaveBeenCalled()
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
  })

  it('does nothing with a link that is an address of the web: nothing is opened, asked or said', async () => {
    const asked = vi.fn()
    vi.stubGlobal('fetch', asked)
    const before = tabNames()
    await openLinkOf({ linkedDiagram: 'https://diagrams.example/team/payments.superglass.json' })
    await settled()
    vi.unstubAllGlobals()
    expect(asked).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([])
    expect(vi.mocked(readWorkspaceNames)).not.toHaveBeenCalled()
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
    expect(tabNames()).toEqual(before)
  })

  it('says that the workspace has no such diagram, and opens nothing', async () => {
    await openLinkOf({ linkedDiagram: 'gone.superglass.json' })
    expect(toasts.messages()).toEqual([LINK_SAYS.notInWorkspace('gone.superglass.json')])
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
  })

  it('says so where no workspace answers', async () => {
    vi.mocked(readWorkspaceNames).mockResolvedValue(null)
    await openLinkOf(PAYMENTS)
    expect(toasts.messages()).toEqual([LINK_SAYS.noWorkspace('payments.superglass.json')])
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
  })
})

describe('bringing a diagram of the workspace to the stage by its id, as a link does and as a program asks', () => {
  /** Says that the tab named `name` shows the workspace's diagram `id`. */
  const inWorkspace = (name: string, id: string): string => {
    const key = keyOf(name)
    useDocTabs.setState((tabs) => ({ kept: { ...tabs.kept, [key]: { ...tabs.kept[key], workspace: id } } }))
    return key
  }

  it('opens it in a new tab, in front, beside the tab that was in front, and says nothing over the stage', async () => {
    const cameFrom = useDoc.getState().doc.name
    expect(await showInTab('payments')).toBe('opened')
    await settled()
    expect(vi.mocked(openDiagramOfWorkspace).mock.calls).toEqual([['payments']])
    expect(tabNames()).toEqual([cameFrom, 'Payments*'])
    expect(toasts.messages()).toEqual([])
  })

  it('gives it the tab of a blank diagram in front, and leaves no empty tab', async () => {
    startNewDocument()
    expect(await showInTab('payments')).toBe('opened')
    await settled()
    expect(tabNames()).toEqual(['Payments*'])
  })

  it('brings the tab that it has to the front, opens no second one, and says nothing', async () => {
    openBeside('Payments')
    openBeside('Other')
    await settled()
    const key = inWorkspace('Payments', 'payments')
    expect(await showInTab('payments')).toBe('front')
    expect(vi.mocked(bringToFront).mock.calls).toEqual([[key]])
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([])
  })

  it('answers that it is in front already, moves nothing and says nothing: the sentence of a link is the link’s own', async () => {
    openBeside('Payments')
    await settled()
    inWorkspace('Payments', 'payments')
    const before = tabNames()
    expect(await showInTab('payments')).toBe('here')
    expect(vi.mocked(bringToFront)).not.toHaveBeenCalled()
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })

  it(`opens nothing where ${MAX_TABS} tabs are open, answers what "New tab" says then, and says nothing over the stage`, async () => {
    for (let n = 2; n <= MAX_TABS; n++) openBeside(`Diagram ${n}`)
    await settled()
    const before = tabNames()
    expect(await showInTab('payments')).toEqual({ why: `${WHY_NOT.full}.` })
    expect(vi.mocked(openDiagramOfWorkspace)).not.toHaveBeenCalled()
    expect(tabNames()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })

  it('answers that it could not where the tab did not come to the front, or the workspace did not give the diagram', async () => {
    vi.mocked(openDiagramOfWorkspace).mockReset().mockResolvedValue(false)
    const before = tabNames()
    expect(await showInTab('payments')).toBe('not')
    expect(tabNames()).toEqual(before)
    openBeside('Payments')
    openBeside('Other')
    await settled()
    inWorkspace('Payments', 'payments')
    vi.mocked(bringToFront).mockResolvedValueOnce(false)
    expect(await showInTab('payments')).toBe('not')
  })
})
