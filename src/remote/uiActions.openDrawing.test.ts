// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, HELD_PRESENTING, refusedBecause } from '../api/view'
import { WHY_NOT } from '../docTabs/words'
import { useUI } from '../store/uiStore'
import type { TabLanding } from '../ui/docTabs/linked'
import { FREE_HAND } from './hand'
import { applyAndTell, OPEN_DRAWING_SAID, openDrawingsBy } from './uiActions'

/*
 * A page obeys the action that names another diagram of the workspace by the road of a link (the tabs' own
 * rows hold that road), which the app's start hands it (src/app/boot.ts), and says, in words an agent reads,
 * which of its ends it came to.
 */

const showInTab = vi.fn<(id: string) => Promise<TabLanding>>()

const told = async (action: object): Promise<{ understood: boolean; did: string }> => (await applyAndTell([{ type: 'openDrawing', ...action }], FREE_HAND))[0]
const landing = (end: TabLanding): void => void showInTab.mockResolvedValue(end)

beforeEach(() => {
  showInTab.mockReset()
  openDrawingsBy(showInTab)
})
afterEach(() => useUI.setState({ presenting: false }))

describe('the action that opens another diagram of the workspace, on a page', () => {
  it('asks the road of a link for the diagram by its id, and for nothing else', async () => {
    landing('opened')
    await told({ drawing: 'checkout' })
    expect(showInTab.mock.calls).toEqual([['checkout']])
  })

  it.each([
    ['here', `${DID.nothing}; that diagram is on the stage already.`],
    ['front', `${DID.done}; the tab of that diagram came to the front.`],
    ['opened', `${DID.done}; the diagram opened in a tab of its own, in front.`],
    ['not', refusedBecause('The diagram could not be opened on this page.')],
  ] as const)('says of the end "%s": %s', async (end, said) => {
    landing(end)
    expect(await told({ drawing: 'checkout' })).toEqual({ understood: true, did: said })
    expect(OPEN_DRAWING_SAID[end]).toBe(said)
  })

  it('is refused with the sentence of "New tab" where no tab can be made', async () => {
    landing({ why: `${WHY_NOT.full}.` })
    expect(await told({ drawing: 'checkout' })).toEqual({ understood: true, did: refusedBecause(`${WHY_NOT.full}.`) })
  })

  it('is held back while the person presents, whatever it says, and the road is not asked', async () => {
    useUI.setState({ presenting: true })
    expect((await told({ drawing: 'checkout' })).did).toBe(HELD_PRESENTING)
    expect((await told({ drawing: 'checkout', evenPresenting: true })).did).toBe(HELD_PRESENTING)
    expect(showInTab).not.toHaveBeenCalled()
  })

  it('answers that it could not until the start of the app has said who opens a diagram', async () => {
    openDrawingsBy(() => Promise.resolve('not'))
    expect((await told({ drawing: 'checkout' })).did).toBe(OPEN_DRAWING_SAID.not)
  })

  it.each([undefined, 7, ['checkout'], ''])('does not understand %j as a diagram, and asks the road nothing', async (drawing) => {
    expect((await told({ drawing })).understood).toBe(false)
    expect(showInTab).not.toHaveBeenCalled()
  })
})
