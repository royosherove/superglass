import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { FOLDER_KEY } from './folderMemory'
import { saveToWorkspace } from './workspace'

/**
 * "Save to the workspace and continue" (./workspace.ts) and the folder the browser kept under the id the server
 * gives: a server and a way to open the diagram of this file's own, and a storage in the browser's place. The
 * Agent tab's button, the dialog that connects an agent (src/ui/connect/ConnectDialog.tsx) and the live feed's
 * panel (src/sim/bar/LiveFeedPanel.tsx) all save through this one function, so what holds here holds on each road.
 */

/** How the link answers an open: true, linked; false, the diagram could not be had; null, the person went on and the answer was let go. */
const opened = vi.hoisted(() => ({ opens: true as boolean | null, ids: [] as string[] }))
vi.mock('../../remote', () => ({
  askedNow: () => ({ turn: 1, drawing: 'on the stage' }),
  openWorkspaceDiagram: async (id: string) => {
    opened.ids.push(id)
    return opened.opens
  },
}))

const KEPT = '{"checkout":{"folder":"~/code/old","noted":true},"flow":{"folder":"/x"}}'
let storage: ReturnType<typeof memoryStorage>
let answer: () => Response

beforeEach(() => {
  storage = memoryStorage({ [FOLDER_KEY]: KEPT })
  opened.opens = true
  opened.ids = []
  answer = () => Response.json({ id: 'checkout' }, { status: 201 })
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('fetch', async () => answer())
  vi.stubGlobal('window', { location: { href: 'http://127.0.0.1:4317/?sample=tiny' }, history: { state: null, replaceState: () => undefined } })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const kept = (): unknown => JSON.parse(storage.items.get(FOLDER_KEY) ?? '{}')

describe('a diagram saved to the workspace', () => {
  it('forgets what the browser kept under the id the server gave it, an earlier diagram\'s folder and its "Put away", and no other diagram\'s', async () => {
    expect(await saveToWorkspace()).toBe('checkout')
    expect(opened.ids).toEqual(['checkout'])
    expect(kept()).toEqual({ flow: { folder: '/x' } })
  })

  it('forgets it also where the page could not open the diagram afterwards: the person is told to open that id themselves', async () => {
    opened.opens = false
    await expect(saveToWorkspace()).rejects.toThrow('?doc=checkout')
    expect(kept()).toEqual({ flow: { folder: '/x' } })
  })

  it('resolves with the id, and leaves the address as it is, where the person went on to another drawing before the workspace answered: the diagram is saved, and no failure is told', async () => {
    opened.opens = null
    const replaced = vi.spyOn(window.history, 'replaceState')
    expect(await saveToWorkspace()).toBe('checkout')
    expect(opened.ids).toEqual(['checkout'])
    expect(replaced).not.toHaveBeenCalled()
  })

  it('forgets nothing where the server gave no id: it refused the save, or did not answer', async () => {
    answer = () => Response.json({ error: 'A diagram named "Checkout" is there already.' }, { status: 409 })
    await expect(saveToWorkspace()).rejects.toThrow('A diagram named "Checkout" is there already.')
    answer = () => {
      throw new TypeError('fetch failed')
    }
    await expect(saveToWorkspace()).rejects.toThrow('The local Superglass server is not answering, so the diagram was not saved.')
    expect(opened.ids).toEqual([])
    expect(storage.items.get(FOLDER_KEY)).toBe(KEPT)
  })
})

describe('a drawing that its file would not give back', () => {
  /** A drawing of so many layers on the stage, and how often the server was asked from then on. */
  const withLayers = (count: number): { asked: () => number } => {
    const doc = createDocument('Many layers')
    useDoc.setState({ doc: { ...doc, layers: Array.from({ length: count }, (_, index) => createLayer(`Layer ${index + 1}`, index)) } })
    let asked = 0
    answer = () => {
      asked += 1
      return Response.json({ id: 'checkout' }, { status: 201 })
    }
    return { asked: () => asked }
  }
  const realText = LIMITS.text

  afterEach(() => {
    ;(LIMITS as { text: number }).text = realText
    useDoc.setState({ doc: createDocument() })
  })

  it('is not sent where it holds more layers than a file may: the save says what Save to a file says, and the server is asked nothing', async () => {
    const server = withLayers(LIMITS.layers + 1)
    await expect(saveToWorkspace()).rejects.toThrow(new Error('This diagram has 201 layers, more than the 200 Superglass can open. Nothing was saved.'))
    expect(server.asked()).toBe(0)
    expect(opened.ids).toEqual([])
    expect(storage.items.get(FOLDER_KEY)).toBe(KEPT)
  })

  it('is not sent where its file would be longer than a drawing file may be, and says so in the words of Save to a file', async () => {
    const server = withLayers(3)
    ;(LIMITS as { text: number }).text = 200
    await expect(saveToWorkspace()).rejects.toThrow(/^This drawing is too long to be saved as one file: its file would be (more than )?[\d,]+ characters long, and a drawing file holds 200 at the most, so nothing was saved\./)
    expect(server.asked()).toBe(0)
  })

  it('is sent as before where it holds as many layers as a file may', async () => {
    const server = withLayers(LIMITS.layers)
    expect(await saveToWorkspace()).toBe('checkout')
    expect(server.asked()).toBe(1)
  })
})
