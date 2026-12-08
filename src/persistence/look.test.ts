// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapeThemes } from '../art/registry'
import { conceptById, conceptLook, createDocument, createNode } from '../model/defaults'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument, NodeItem, RunSummary } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { initPersistence, openFromText, pausePersistence, recentDiagrams, reopenPrevious, resumePersistence, shutdownPersistence, startNewDocument } from './index'
import { differsByMoreThanLook, LOOK } from './look'
import { noteWorkspaceDiagram } from './opened'
import { messageLeft } from './replace'
import { diagram, edit, fakeSamples, openDocument, recordToasts, showPage, visit } from './testing/app'
import { nested } from './testing/documents'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

const store = () => useDoc.getState()
const firstLayer = () => openDocument().layers[0].id
const firstShape = () => Object.keys(openDocument().nodes)[0]

/** Each thing that is look, changed on the stage as the app's own actions change it, to a value a new diagram does not have. */
const CHANGE: Record<(typeof LOOK)[number]['part'], () => void> = {
  visible: () => store().updateLayer(firstLayer(), { visible: false }),
  locked: () => store().updateLayer(firstLayer(), { locked: true }),
  solid: () => store().updateLayer(firstLayer(), { solid: 0.6 }),
  outlineOnly: () => store().updateLayer(firstLayer(), { outlineOnly: true }),
  showLayerPlanes: () => store().updateSettings({ showLayerPlanes: false }),
  shapeTheme: () => store().setShapeTheme('crates'),
}

const changeLook = (look: (typeof LOOK)[number]): void => CHANGE[look.part]()

/** What a person makes: each is work, whatever else is look. */
const WORK: ReadonlyArray<[string, () => void]> = [
  ['a shape moved', () => store().updateNode(firstShape(), { position: { x: 480, z: 0 } })],
  ['a name typed', () => store().updateNode(firstShape(), { label: 'Typed by a person' })],
  ['a shape drawn', () => void edit('Drawn by a person')],
  ['a saved view added', () => void store().saveView('Mine', { position: [10, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 })],
  ['a run kept', () => store().keepRun({ id: 'run_1', name: 'Kept' } as RunSummary)],
  ['a scenario added', () => void store().addScenario({ name: 'A ticket of mine' })],
  ['a layer renamed', () => store().updateLayer(firstLayer(), { name: 'Mine' })],
  ['a layer added', () => void store().addLayer()],
]

/** A diagram as it can be had again, and the same after `acts` on the stage. */
function after(...acts: Array<() => void>): { hadAgain: ArchDocument; now: ArchDocument } {
  const hadAgain = diagram('Payments')
  store().setDocument(hadAgain)
  for (const act of acts) act()
  return { hadAgain, now: openDocument() }
}

describe('whether a diagram differs from what can be had again by more than its look', () => {
  it('has a change to try for every thing that is look', () => {
    expect(Object.keys(CHANGE).sort()).toEqual(LOOK.map((look) => look.part).sort())
  })

  it.each(LOOK.map((look) => [`${look.of}: ${look.part}`, look] as const))('%s changed alone is no work', (_name, look) => {
    const { hadAgain, now } = after(() => changeLook(look))
    // The act did change the document: the case holds something.
    expect(now).not.toEqual(hadAgain)
    expect(differsByMoreThanLook(now, hadAgain)).toBe(false)
  })

  it.each(LOOK.map((look) => [`${look.of}: ${look.part}`, look] as const))('%s changed with one real change is work', (_name, look) => {
    for (const [, work] of WORK) {
      const { hadAgain, now } = after(() => changeLook(look), work)
      expect(differsByMoreThanLook(now, hadAgain)).toBe(true)
    }
  })

  it('every thing that is look changed at once is no work', () => {
    const { hadAgain, now } = after(...LOOK.map((look) => () => changeLook(look)))
    expect(differsByMoreThanLook(now, hadAgain)).toBe(false)
  })

  it.each(WORK)('%s alone is work', (_name, work) => {
    const { hadAgain, now } = after(work)
    expect(differsByMoreThanLook(now, hadAgain)).toBe(true)
  })

  it('reads the layers of the diagrams inside shapes too, whichever diagram is open', () => {
    const hadAgain = nested()
    store().setDocument(hadAgain)
    expect(store().enterDiagram('n_api')).toBe(true)
    store().updateLayer(firstLayer(), { visible: false })
    expect(differsByMoreThanLook(openDocument(), hadAgain)).toBe(false)
    edit('Drawn inside')
    expect(differsByMoreThanLook(openDocument(), hadAgain)).toBe(true)
  })
})

/** Every shape theme of this app, and concepts each of them draws in a way of its own. */
const THEMES = shapeThemes().map((theme) => theme.id)
const CONCEPTS = ['conversation', 'user', 'always-on-agent', 'inbox', 'trigger', 'developer', 'bedrock', 'agent-session', 'reviewer']

/** A drawing in a shape theme, with one shape for each of `CONCEPTS` as that theme draws it. */
function drawnIn(theme: string): ArchDocument {
  const doc = createDocument('Mine')
  doc.settings.shapeTheme = theme
  for (const concept of CONCEPTS) {
    const node = createNode({ concept, theme, layerId: doc.layers[0].id })
    doc.nodes[node.id] = node
  }
  return doc
}

const shapeOf = (doc: ArchDocument, concept: string): NodeItem => Object.values(doc.nodes).find((node) => node.concept === concept)!
const styleOf = (doc: ArchDocument, concept: string): Record<string, unknown> => ({ ...shapeOf(doc, concept).style })

/** The drawing with one style value of one shape set, as a person sets it. */
function styled(doc: ArchDocument, concept: string, key: string, value: unknown): ArchDocument {
  const node = shapeOf(doc, concept)
  return { ...doc, nodes: { ...doc.nodes, [node.id]: { ...node, style: { ...node.style, [key]: value } } } }
}

/** Every style value a theme gives each of `CONCEPTS`. */
const givenBy = (theme: string): Array<[concept: string, key: string, value: unknown]> =>
  CONCEPTS.flatMap((concept) => Object.entries(conceptLook(conceptById(concept)!, theme).style).map(([key, value]): [string, string, unknown] => [concept, key, value]))

/**
 * The style values of `given` that, set one at a time on `stage`, are NOT read as work against `hadAgain`: none
 * may be. A value the shape has already is no change and is left out.
 */
const readAsLook = (stage: ArchDocument, hadAgain: ArchDocument, given: ReturnType<typeof givenBy>): string[] =>
  given
    .filter(([concept, key, value]) => value !== styleOf(stage, concept)[key])
    .filter(([concept, key, value]) => !differsByMoreThanLook(styled(stage, concept, key, value), hadAgain))
    .map(([concept, key, value]) => `${concept}.${key} = ${JSON.stringify(value)}`)

describe('a style a person gave a shape that stands for a concept is work, whatever the shape theme would have given', () => {
  const pairs = THEMES.flatMap((theme) => THEMES.filter((other) => other !== theme).map((other) => [theme, other] as const))

  it.each(pairs)('%s: the theme switched to %s alone is no work', (theme, other) => {
    const hadAgain = drawnIn(theme)
    expect(differsByMoreThanLook(applyShapeTheme(hadAgain, other), hadAgain)).toBe(false)
  })

  it.each(pairs)('%s: switched to %s and back is no work', (theme, other) => {
    const hadAgain = drawnIn(theme)
    expect(differsByMoreThanLook(applyShapeTheme(applyShapeTheme(hadAgain, other), theme), hadAgain)).toBe(false)
  })

  it.each(pairs)('%s: every style value set to what %s gives its concept is work', (theme, other) => {
    const hadAgain = drawnIn(theme)
    expect(readAsLook(hadAgain, hadAgain, givenBy(other))).toEqual([])
  })

  it.each(pairs)('%s: switched to %s, then every style value set back to what the first theme gave is work', (theme, other) => {
    const hadAgain = drawnIn(theme)
    expect(readAsLook(applyShapeTheme(hadAgain, other), hadAgain, givenBy(theme))).toEqual([])
  })

  it('a name made bold in "Icon tiles" is work, though the classic theme draws that name bold', () => {
    const hadAgain = drawnIn('tiles')
    expect(styleOf(hadAgain, 'conversation').bold).toBe(false)
    expect(differsByMoreThanLook(styled(hadAgain, 'conversation', 'bold', true), hadAgain)).toBe(true)
  })

  it('a body coloured with the swatch that is the classic theme’s own colour for the concept is work', () => {
    const hadAgain = drawnIn('tiles')
    const orange = conceptLook(conceptById('user')!, 'classic').style.fill
    expect(styleOf(hadAgain, 'user').fill).not.toBe(orange)
    expect(differsByMoreThanLook(styled(hadAgain, 'user', 'fill', orange), hadAgain)).toBe(true)
  })

  it('in a shape theme this app does not have, a body coloured is work', () => {
    const hadAgain = drawnIn('x-a-set-that-is-not-here')
    expect(differsByMoreThanLook(styled(hadAgain, 'user', 'fill', '#123456'), hadAgain)).toBe(true)
  })
})

describe('a diagram whose look alone was changed, and the list of recent diagrams', () => {
  let toasts: ReturnType<typeof recordToasts>
  /** What the list holds, most recent first, as `name` or `name*` for a diagram with unsaved changes. */
  const listed = () => recentDiagrams().map((entry) => `${entry.name}${entry.unsaved ? '*' : ''}`)
  /** Another diagram takes the stage, put there by a hand that is not this module's (the examples browser). */
  const look = (name: string) => store().setDocument(diagram(name))
  /** The screen closes what was said so far, as a person does: what is said of the list next starts anew. */
  const closeSaid = () => {
    for (const toast of toasts.all) messageLeft(toast.message)
  }
  /** Six diagrams with work that was never saved more than fill the list's places; "Six" is on the stage as it can be had again. */
  const allOfMine = () => {
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
      edit(`Work in ${name}`)
      look(name)
    }
    edit('Work in Five')
    look('Six')
    closeSaid()
    toasts.clear()
    return listed()
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    localStorage.clear()
    sessionStorage.clear()
    visit()
    fakeSamples.state = 'ok'
    initPersistence()
    toasts = recordToasts()
  })

  afterEach(() => {
    shutdownPersistence()
    closeSaid()
    toasts.stop()
    vi.restoreAllMocks()
    vi.useRealTimers()
    showPage()
  })

  it.each(LOOK.map((look) => [`${look.of}: ${look.part}`, look] as const))('%s: never takes a place from work that was never saved, and nothing is said', (_name, kind) => {
    const mine = allOfMine()
    expect(mine).toEqual(['Five*', 'Four*', 'Three*', 'Two*', 'One*', 'Welcome example*'])
    changeLook(kind)
    // The stage's own mark is as it was: the drawing is changed, and Ctrl+S has something to save.
    expect(store().dirty).toBe(true)
    look('Seven')

    expect(listed()).toEqual(mine)
    expect(toasts.all).toEqual([])
  })

  it.each(WORK)('%s: is work, is kept beyond the places, and nothing leaves the list or is said of it', (_name, work) => {
    const mine = allOfMine()
    work()
    look('Seven')

    expect(listed()).toEqual(['Six*', ...mine])
    expect(toasts.matching(/make way|gone|no room/)).toEqual([])
  })

  it('a diagram that was only looked at another way comes back as it was looked at, with nothing unsaved in it', () => {
    look('Six')
    store().updateLayer(firstLayer(), { visible: false })
    const hidden = openDocument()
    startNewDocument()

    expect(listed()).toEqual(['Six', 'Welcome example'])
    expect(toasts.messages()).toEqual(['Started a new diagram. The previous one is kept: File, Reopen previous.'])
    reopenPrevious()
    expect(openDocument()).toEqual(hidden)
    expect(store().dirty).toBe(false)
  })

  it('after a save, a change of look alone is no work; a shape moved after it is', () => {
    look('Six')
    edit('Saved to a file')
    store().markSaved()
    store().updateLayer(firstLayer(), { locked: true })
    look('Seven')
    expect(listed()).toEqual(['Six', 'Welcome example'])

    edit('Never saved')
    store().updateSettings({ showLayerPlanes: false })
    look('Eight')
    expect(listed()).toEqual(['Seven*', 'Six', 'Welcome example'])
  })

  it('a diagram that came back with its unsaved work holds it still, whatever of its look is changed after', () => {
    look('Six')
    edit('Never saved')
    startNewDocument()
    expect(listed()).toEqual(['Six*', 'Welcome example'])
    reopenPrevious()
    expect(store().dirty).toBe(true)
    store().updateLayer(firstLayer(), { visible: false })
    startNewDocument()

    expect(listed()).toEqual(['Six*', 'Welcome example'])
  })

  it('a file that needed repairs is in no place as it stands: a change of its look after it leaves it work', () => {
    const broken = serializeDocument(diagram('Hand made')).replace('"layerSpacing": 240', '"layerSpacing": 99999')
    openFromText(broken)
    expect(store().dirty).toBe(true)
    store().updateSettings({ showLayerPlanes: false })
    startNewDocument()

    expect(listed()).toEqual(['Hand made*', 'Welcome example'])
  })

  describe('a workspace diagram that the workspace deleted while it was open', () => {
    /** The tab is linked to a workspace diagram (`open` of src/remote/sync.ts), which is then deleted there: the link lets go by itself. */
    const deletedWhileOpen = (): void => {
      const line = diagram('Beta line')
      pausePersistence()
      noteWorkspaceDiagram(line.id, line.name, 'beta', () => {})
      store().setDocument(line)
      resumePersistence()
    }

    it('can be had from nowhere: a change of its look after that is work', () => {
      deletedWhileOpen()
      expect(store().dirty).toBe(false)
      store().updateLayer(firstLayer(), { visible: false })
      look('Seven')

      expect(listed()).toContain('Beta line*')
    })

    it('stays so whatever takes the stage’s mark off again without a save (a picture taken of it)', () => {
      deletedWhileOpen()
      // As a capture does (`alter` of src/export/capture.ts): a change of its own, and the mark off again at once.
      store().updateSettings({ showLayerPlanes: false })
      useDoc.setState((state) => ({ doc: { ...state.doc }, dirty: false }))
      store().updateLayer(firstLayer(), { locked: true })
      look('Seven')

      expect(listed()).toContain('Beta line*')
    })

    it('can be had again once it is saved to a file: a change of look after the save is no work', () => {
      deletedWhileOpen()
      edit('Saved to a file')
      store().markSaved()
      store().updateLayer(firstLayer(), { locked: true })
      look('Seven')

      expect(listed()).toContain('Beta line')
      expect(listed()).not.toContain('Beta line*')
    })
  })

  it('takes every change as work where what can be had again is not known (a diagram that came back changed)', () => {
    // As a reload brings a changed diagram back from the browser's copy: changed from the first moment.
    useDoc.setState({ doc: diagram('Came back'), dirty: true })
    store().updateLayer(firstLayer(), { visible: false })
    startNewDocument()
    expect(listed()).toEqual(['Came back*'])
  })
})
