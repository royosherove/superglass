// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { borrowDocument, lendPage } from '../export/capture'
import { backgroundOf } from '../model/backgroundOf'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { replaceDocument } from '../persistence/replace'
import { asKept, keptNow, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { takeOf } from '../ui/docTabs/taken'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { workspace } from './testkit'

/**
 * A film on a page of another colour has the drawing for as long as it is made. What the workspace is sent, what
 * Undo and Redo hold and what is put away in that time is the drawing without the page.
 */

const OWN = '#1b2a41 #101418'
const PAGE = '#ffffff #ffffff'

function mill(id = 'd_mill', background = '#1b2a41', inside = '#101418'): ArchDocument {
  const bare = createDocument('Mill')
  const { doc } = applyOps({ ...bare, id, settings: { ...bare.settings, background } }, [
    { op: 'addShape', id: 'race', kind: 'box', label: 'Race', position: { x: 0, z: 0 } },
    { op: 'createSubDiagram', shape: 'race', name: 'Inside' },
    { op: 'addShape', id: 'sluice', kind: 'box', label: 'Sluice', diagram: 'g1', position: { x: 0, z: 0 } },
  ])
  return { ...doc, diagrams: { g1: { ...doc.diagrams!.g1, background: inside } } }
}

/** The colour of the drawing and the one of its diagram inside, as a document says them. */
const colours = (doc: ArchDocument): string => `${doc.settings.background} ${doc.diagrams!.g1.background}`
const store = () => useDoc.getState()
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** The link has sent all that it is going to send. */
const quiet = () => tick(6000)

/** A film on white takes the stage as the export does; what is handed back ends it. */
function film(): () => void {
  let giveBack = (): void => {}
  useUI.getState().setExporting(true)
  lendPage('#ffffff', (back) => (giveBack = back), true)
  return () => {
    giveBack()
    useUI.getState().setExporting(false)
  }
}

async function linked(more: Record<string, ArchDocument> = {}) {
  const server = workspace({ mill: mill(), ...more })
  expect(await openWorkspaceDiagram('mill')).toBe(true)
  await quiet()
  return { server, file: () => server.holds('mill')! }
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ toasts: [], exporting: false })
})
afterEach(() => {
  disconnectFromWorkspace()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('while a film on another page has a drawing with a diagram inside', () => {
  it('shows the page on the stage and sends nothing, whether time runs or the page is left', async () => {
    const { server, file } = await linked()
    const found = store().doc
    const end = film()
    expect(colours(store().doc)).toBe(PAGE)
    const seen = new Set<string>()
    for (let at = 0; at < 40; at++) {
      await tick(100)
      seen.add(colours(file()))
    }
    window.dispatchEvent(new Event('pagehide'))
    await tick(50)
    expect([...seen, colours(file()), server.written.length]).toEqual([OWN, OWN, 0])
    end()
    await quiet()
    expect(store().doc).toBe(found)
    expect([server.written.length, store().dirty, store().past.length, useRemote.getState().state]).toEqual([0, false, 0, 'saved'])
  })

  it('sends an edit of before without the page as the page is left', async () => {
    const { server, file } = await linked()
    store().renameDocument('Mine')
    const end = film()
    window.dispatchEvent(new Event('pagehide'))
    await quiet()
    expect([file().name, colours(file()), server.written.length]).toEqual(['Mine', OWN, 1])
    end()
    await quiet()
    expect([colours(store().doc), server.written.length]).toEqual([OWN, 1])
  })

  it('lets a change of an agent in once the film has ended, as one step on the drawing as it was', async () => {
    const { server, file } = await linked()
    const end = film()
    server.change('mill', applyOps(file(), [{ op: 'addShape', id: 'cog', kind: 'box', label: 'Cog', position: { x: 600, z: 0 } }]).doc)
    await tick(3000)
    expect([colours(store().doc), Object.hasOwn(store().doc.nodes, 'cog')]).toEqual([PAGE, false])
    end()
    await quiet()
    expect([colours(store().doc), Object.hasOwn(store().doc.nodes, 'cog'), store().past.map(colours)]).toEqual([OWN, true, [OWN]])
    store().undo()
    await quiet()
    expect([colours(store().doc), Object.hasOwn(store().doc.nodes, 'cog'), colours(file()), Object.hasOwn(file().nodes, 'cog')]).toEqual([OWN, false, OWN, false])
  })

  const CHANGES = [
    { change: 'a step', make: () => store().updateNode('race', { position: { x: 500, z: 0 } }) },
    {
      change: 'a drag that begins and ends',
      make: () => {
        store().begin()
        store().updateNode('race', { position: { x: 300, z: 0 } })
        store().updateNode('race', { position: { x: 500, z: 0 } })
        store().commit()
      },
    },
  ]
  it.each(CHANGES)('keeps $change with a step of Undo of its own, and Redo brings back that alone', async ({ make }) => {
    const { file } = await linked()
    const end = film()
    make()
    await tick(2000)
    expect([colours(store().doc), colours(file())]).toEqual([PAGE, OWN])
    end()
    await quiet()
    const told = () => [colours(store().doc), store().doc.nodes.race.position.x, colours(file()), file().nodes.race.position.x]
    expect([told(), store().past.map(colours)]).toEqual([[OWN, 500, OWN, 500], [OWN]])
    store().undo()
    await quiet()
    expect(told()).toEqual([OWN, 0, OWN, 0])
    store().redo()
    await quiet()
    expect(told()).toEqual([OWN, 500, OWN, 500])
  })

  it.each(['let go', 'given up'] as const)('keeps the page out of a drag that is still held as the film ends and is then %s', async (how) => {
    const { file } = await linked()
    const end = film()
    store().begin()
    store().updateNode('race', { position: { x: 500, z: 0 } })
    end()
    if (how === 'let go') store().commit()
    else store().cancel()
    await quiet()
    const x = how === 'let go' ? 500 : 0
    expect([colours(store().doc), store().doc.nodes.race.position.x, store().past.map(colours)]).toEqual([OWN, x, how === 'let go' ? [OWN] : []])
    expect([colours(file()), file().nodes.race.position.x]).toEqual([OWN, x])
  })

  it('keeps the change of a person and the change of an agent made during one film', async () => {
    const { server, file } = await linked()
    const end = film()
    store().updateNode('race', { position: { x: 500, z: 0 } })
    server.change('mill', applyOps(file(), [{ op: 'setSettings', background: '#223344' }]).doc)
    await tick(2000)
    end()
    await quiet()
    const now = (doc: ArchDocument) => [colours(doc), doc.nodes.race.position.x]
    expect([now(store().doc), now(file())]).toEqual([['#223344 #101418', 500], ['#223344 #101418', 500]])
    store().undo()
    expect(now(store().doc)).toEqual(['#223344 #101418', 0])
  })

  it('leaves Undo and Redo until it has ended', async () => {
    await linked()
    store().renameDocument('One')
    store().renameDocument('Two')
    store().undo()
    const end = film()
    const before = [store().doc, store().past, store().future]
    store().undo()
    store().redo()
    expect([store().doc, store().past, store().future]).toEqual(before)
    end()
    store().redo()
    expect([store().doc.name, colours(store().doc)]).toEqual(['Two', OWN])
  })

  it('gives back nothing over a colour that a person chose meanwhile', async () => {
    const { file } = await linked()
    const end = film()
    store().updateSettings({ background: '#334455' })
    end()
    await quiet()
    expect([colours(store().doc), colours(file()), store().past.map(colours)]).toEqual(['#334455 #101418', '#334455 #101418', [OWN]])
  })

  it('goes into the shape and ends there with nothing to send and no step', async () => {
    const { server } = await linked()
    const end = film()
    expect(store().enterDiagram('race')).toBe(true)
    expect(backgroundOf(store().doc)).toBe('#ffffff')
    await tick(2000)
    end()
    await quiet()
    expect([colours(store().doc), store().doc.openDiagramId, store().past.length, store().dirty, server.written.length]).toEqual([OWN, 'g1', 0, false, 0])
    store().exitDiagram()
    await quiet()
    expect([colours(store().doc), server.written.length]).toEqual([OWN, 0])
  })

  it('goes in and out again and leaves the same', async () => {
    const { server } = await linked()
    const end = film()
    store().enterDiagram('race')
    await tick(700)
    store().exitDiagram()
    await tick(700)
    end()
    await quiet()
    expect([colours(store().doc), store().past.length, store().dirty, server.written.length]).toEqual([OWN, 0, false, 0])
  })

  it('has another diagram of the workspace wait for its end, and leaves the first file as it was', async () => {
    const { server, file } = await linked({ barn: { ...mill('d_barn', '#223344', '#334455'), name: 'Barn' } })
    const end = film()
    let opened = false
    void openWorkspaceDiagram('barn').then(() => (opened = true))
    await tick(3000)
    expect([opened, colours(file())]).toEqual([false, OWN])
    end()
    await quiet()
    expect([opened, store().doc.name, colours(store().doc), colours(file()), server.written.length]).toEqual([true, 'Barn', '#223344 #334455', OWN, 0])
  })

  it('puts the drawing away without the page where another one takes its stage', async () => {
    const { server, file } = await linked()
    const found = store().doc
    const end = film()
    expect(takeOf(store()).doc).toBe(found)
    expect(keptNow().doc).toBe(found)
    replaceDocument(mill('d_loose', '#445566', '#556677'))
    store().renameDocument('Loose one')
    expect(store().past.length).toBe(1)
    end()
    await quiet()
    expect([colours(store().doc), store().doc.name, colours(file()), server.written.length]).toEqual(['#445566 #556677', 'Loose one', OWN, 0])
  })

  it.each([['film', true], ['picture', false]] as const)('changes nothing of another drawing that takes the stage of a %s', async (_of, travels) => {
    await linked()
    const { layerSpacing } = store().doc.settings
    const unfolds = borrowDocument((draft) => {
      draft.settings.layerSpacing = layerSpacing
    }, travels)
    const flatten = () =>
      unfolds.change((draft) => {
        draft.settings.layerSpacing = 7
      })
    flatten()
    expect(store().doc.settings.layerSpacing).toBe(7)
    const loose = mill('d_loose', '#445566', '#556677')
    replaceDocument(loose)
    flatten()
    flatten()
    expect([store().doc.settings.layerSpacing, colours(store().doc), store().dirty]).toEqual([loose.settings.layerSpacing, '#445566 #556677', false])
    unfolds.giveBack()
    expect([store().doc.settings.layerSpacing, store().past.length, store().inGesture()]).toEqual([loose.settings.layerSpacing, 0, false])
  })

  it('takes off what every part of the film laid, for as long as the part lasts', async () => {
    const { file } = await linked()
    const end = film()
    const { layerSpacing } = store().doc.settings
    const unfolds = borrowDocument((draft) => {
      draft.settings.layerSpacing = layerSpacing
    })
    unfolds.change((draft) => {
      draft.settings.layerSpacing = 7
    })
    await tick(2000)
    expect([asKept(store().doc).settings.layerSpacing, file().settings.layerSpacing]).toEqual([layerSpacing, layerSpacing])
    unfolds.giveBack()
    await tick(2000)
    expect([colours(store().doc), store().doc.settings.layerSpacing, colours(file())]).toEqual([PAGE, layerSpacing, OWN])
    end()
    expect(colours(store().doc)).toBe(OWN)
  })
})
