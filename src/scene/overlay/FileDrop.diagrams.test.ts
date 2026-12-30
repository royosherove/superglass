// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
import { WHY_NOT } from '../../docTabs/words'
import { WHILE_OPENING } from '../../drop/diagramsSaid'
import type { Lists } from '../../drop/tell'
import type { ImportFormat } from '../../import/format'
import type { Imported } from '../../import/result'
import { formatRow } from '../../import/testing/rows'
import { PAST_THE_READ } from '../../import/words'
import { serializeDocument } from '../../model/validate'
import { barGoes } from '../../persistence/converting'
import { diagram, edit } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { freshPage, open, openChanged, tabNames } from '../../ui/docTabs/testkit'
import { takeChosenFiles } from './FileDrop'

/** A drop that brings several diagrams goes its whole road: each opens in a tab of its own, and one message says so. */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

const json = (name: string, text: string): File => new File([text], name, { type: 'application/json' })
const saved = (name: string): File => json(`${name}.superglass.json`, serializeDocument(diagram(name)))
const broken = (name: string): File => json(`${name}.superglass.json`, serializeDocument(diagram(name)).slice(0, -40))
const photo = (name: string): File => new File([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)], name, { type: 'image/png' })
const text = (name: string, said = `a to b, as ${name} has it`): File => new File([said], name, { type: '' })
const run = (name: string): File => json(name, '{"resourceSpans":[]}')

/** A format of another tool whose reader answers this. */
const reads = (word: string, answer: () => Imported | Promise<Imported>, over: Partial<ImportFormat> = {}): ImportFormat =>
  formatRow(word, { load: async () => ({ importer: { read: async () => answer() } }), ...over })
const made = (name: string): Imported => ({ doc: diagram(name), counts: { parts: 1, shapes: 1, connectors: 0 }, leftOut: [], laidOut: true })
const refuses = (): Imported => ({ refused: { kind: 'notThis' } })
const among = (...formats: ImportFormat[]): Lists => ({ formats, neverRead: [] })

const toasts = () => useUI.getState().toasts
const said = () => toasts().map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)

beforeEach(() => {
  barGoes()
  freshPage()
  useUI.setState({ appMode: 'basic', toasts: [], dialog: null, presenting: false, exporting: false })
})

describe('a drop of several diagrams', () => {
  it('opens each in a tab of its own, in the order they came, the last in front, and says so once', async () => {
    openChanged('Mine')
    await takeChosenFiles([saved('Port'), saved('Quay'), saved('Lock')])
    expect(tabNames()).toEqual(['Mine', 'Port', 'Quay', 'Lock*'])
    expect(toasts()).toMatchObject([{ message: 'Opened 3 diagrams, each in a tab of its own.', tone: 'success' }])
  })

  it('has its first take the tab of a blank diagram, and every other a new one, a blank one after it too', async () => {
    open({ ...diagram('Blank'), nodes: {}, edges: {} })
    const empty = json('Empty.superglass.json', serializeDocument({ ...diagram('Empty'), nodes: {}, edges: {} }))
    await takeChosenFiles([empty, saved('Quay')])
    expect(tabNames()).toEqual(['Empty', 'Quay*'])
  })

  it('names a file that cannot be opened with the reason, and opens the ones after it', async () => {
    openChanged('Mine')
    await takeChosenFiles([saved('Port'), broken('Quay'), saved('Lock')])
    expect(tabNames()).toEqual(['Mine', 'Port', 'Lock*'])
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0].tone).toBe('error')
    expect(said()[0]).toMatch(/^Opened 2 diagrams, each in a tab of its own\. “Quay\.superglass\.json” is a Superglass diagram, but the file is damaged/)
  })

  it('says every one that could not be opened where none was, and leaves the drawing as it was', async () => {
    const mine = openChanged('Mine')
    await takeChosenFiles([broken('Port'), broken('Quay')])
    expect(useDoc.getState().doc).toBe(mine)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^No diagram was opened\. “Port.*“Quay/)
  })

  it('leaves out what else came along, and says so in the same message', async () => {
    openChanged('Mine')
    await takeChosenFiles([photo('photo.png'), saved('Port'), json('package.json', '{"name":"shop"}'), saved('Quay')])
    expect(tabNames()).toEqual(['Mine', 'Port', 'Quay*'])
    expect(said()).toEqual(['Opened 2 diagrams, each in a tab of its own. “photo.png”, “package.json” were left out: beside a diagram only diagrams are opened.'])
  })

  it('keeps the sentences of a drop of one diagram where one alone of its files is a diagram', async () => {
    openChanged('Mine')
    await takeChosenFiles([json('package.json', '{"name":"shop"}'), saved('Port')])
    expect(tabNames()).toEqual(['Mine', 'Port*'])
    expect(said()).toEqual(['Opened “Port.superglass.json”.', 'Only the diagram was opened. “package.json” was left out.'])
  })
})

describe('a diagram of a drop that is open in a tab already', () => {
  it('is not opened again: its tab comes to the front with its changes', async () => {
    const port = diagram('Port')
    open(port)
    edit('Mine in Port')
    const changed = useDoc.getState().doc
    openChanged('Other')
    await takeChosenFiles([saved('Quay'), json('Port.superglass.json', serializeDocument(port))])
    expect(tabNames()).toEqual(['Port*', 'Other', 'Quay'])
    expect(useDoc.getState().doc).toBe(changed)
    expect(said()).toEqual(['Opened 1 diagram. “Port.superglass.json” was open in a tab already, which stays as it is.'])
  })

  it('is not laid over the tab in front either, and two copies of one file open one tab', async () => {
    const port = diagram('Port')
    open(port)
    edit('Mine in Port')
    const changed = useDoc.getState().doc
    const quay = serializeDocument(diagram('Quay'))
    await takeChosenFiles([json('Port.superglass.json', serializeDocument(port)), json('Quay.superglass.json', quay), json('Quay copy.superglass.json', quay)])
    expect(tabNames()).toEqual(['Port', 'Quay*'])
    expect(changed.name).toBe('Port')
    expect(said()).toEqual(['Opened 1 diagram. “Port.superglass.json”, “Quay copy.superglass.json” were open in tabs already, which stay as they are.'])
  })
})

describe('the files of other diagram tools in a drop of several', () => {
  it('open beside a diagram of the app, and what was left out of one is said in the one message', async () => {
    openChanged('Mine')
    const seq = reads('seq', () => ({ ...made('Seq'), leftOut: [{ kind: 'notes', count: 2 }] }))
    await takeChosenFiles([text('a.seq'), saved('Port')], among(seq))
    expect(tabNames()).toEqual(['Mine', 'Seq', 'Port*'])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Opened 2 diagrams, each in a tab of its own\. Opened “a\.seq”/)
  })

  it('are read one after another, however many they are', async () => {
    openChanged('Mine')
    let reading = 0
    let most = 0
    const seq = reads('seq', async () => {
      most = Math.max(most, ++reading)
      await Promise.resolve()
      reading--
      return made('Seq')
    })
    await takeChosenFiles(Array.from({ length: 3 }, (_, n) => text(`${n}.seq`)), among(seq))
    expect(tabNames()).toEqual(['Mine', 'Seq', 'Seq', 'Seq*'])
    expect(most).toBe(1)
  })

  it('are kept as files where none of them can be read, however many: each is read once, and none is said to be unread', async () => {
    openChanged('Mine')
    const read = vi.fn(refuses)
    const files = Array.from({ length: 9 }, (_, n) => text(`${n}.seq`))
    await takeChosenFiles(files, among(reads('seq', read, { plainText: true })))
    expect(tabNames()).toEqual(['Mine*'])
    expect(kept()).toEqual(files.map((file) => file.name))
    expect(read).toHaveBeenCalledTimes(9)
    expect(said()).toHaveLength(1)
    expect(said()[0]).not.toContain(PAST_THE_READ)
  })

  it('that are kept so say the sentence that one of them says alone', async () => {
    const lists = among(reads('seq', refuses, { plainText: true }))
    await takeChosenFiles([text('a.seq')], lists)
    const [alone] = said()
    useUI.setState({ toasts: [] })
    freshPage()
    await takeChosenFiles([text('a.seq'), text('b.seq')], lists)
    const why = alone.slice(alone.lastIndexOf('. ', alone.length - 2) + 2)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toContain(why.replace(/\.$/, ''))
  })

  it('of a format that opens only alone open where every file is a diagram, or beside one of another format', async () => {
    openChanged('Mine')
    const sheet = reads('sheet', () => made('Sheet'), { plainText: true, aloneInADrop: true })
    await takeChosenFiles([text('a.sheet'), text('b.sheet')], among(sheet))
    expect(tabNames()).toEqual(['Mine', 'Sheet', 'Sheet*'])
    await takeChosenFiles([text('c.sheet'), photo('photo.png'), saved('Port')], among(sheet))
    expect(tabNames()).toEqual(['Mine', 'Sheet', 'Sheet', 'Sheet', 'Port*'])
  })

  it('of such a format are kept as files beside a picture', async () => {
    openChanged('Mine')
    const sheet = reads('sheet', () => made('Sheet'), { plainText: true, aloneInADrop: true })
    await takeChosenFiles([text('a.sheet'), text('b.sheet'), text('c.txt')], among(sheet))
    expect(tabNames()).toEqual(['Mine*'])
    expect(kept()).toEqual(['a.sheet', 'b.sheet', 'c.txt'])
  })

  it('open from Markdown where a fenced block may hold a diagram: a page of words alone is left out', async () => {
    openChanged('Mine')
    await takeChosenFiles([text('plan.md', '# Plan\n\n```mermaid\nflowchart LR\n  a --> b\n```\n'), text('notes.md', '# Notes\n\nWords.\n'), saved('Port')])
    expect(tabNames()).toEqual(['Mine', 'plan', 'Port*'])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toContain('“notes.md” was left out')
  })
})

describe('a recorded run among the diagrams of a drop in AI factory', () => {
  beforeEach(() => useUI.setState({ appMode: 'factory' }))

  it('is left out with what to do, and the diagrams open', async () => {
    openChanged('Mine')
    await takeChosenFiles([run('night.json'), saved('Port'), saved('Quay')])
    expect(tabNames()).toEqual(['Mine', 'Port', 'Quay*'])
    expect(said()).toEqual(['Opened 2 diagrams, each in a tab of its own. “night.json” is a recorded run: drop it by itself to open it.'])
  })

  it('that comes before one diagram leaves the drop to the diagram, as one that comes after it', async () => {
    openChanged('Mine')
    await takeChosenFiles([run('night.json'), saved('Port')])
    expect(tabNames()).toEqual(['Mine', 'Port*'])
    expect(said()).toEqual(['Opened “Port.superglass.json”.', 'Only the diagram was opened. “night.json” was left out.'])
  })
})

describe('a drop of more diagrams than there are free tabs', () => {
  /** Fills the row of tabs but for `free` of them, with work in the tab in front. */
  const fill = (free: number): void => {
    for (let n = 1; n <= MAX_TABS - free; n++) openChanged(`Tab ${n}`)
  }

  it('opens as many as there are, leaves the work of every tab where it is, and says how many were not opened', async () => {
    fill(2)
    const before = tabNames().map((name) => name.replace('*', ''))
    await takeChosenFiles([saved('Port'), saved('Quay'), saved('Lock'), saved('Weir')])
    expect(tabNames()).toEqual([...before, 'Port', 'Quay*'])
    expect(toasts()).toMatchObject([{ message: `Opened 2 diagrams, each in a tab of its own. 2 diagram files were not opened. ${WHY_NOT.full}.`, tone: 'error' }])
  })

  it('opens none over the tab in front where no tab is free', async () => {
    fill(0)
    const mine = useDoc.getState().doc
    await takeChosenFiles([saved('Port'), saved('Quay')])
    expect(useDoc.getState().doc).toBe(mine)
    expect(tabNames()).toHaveLength(MAX_TABS)
    expect(said()).toEqual([`No diagram was opened. 2 diagram files were not opened. ${WHY_NOT.full}.`])
  })

  it('one file alone still takes the tab in front', async () => {
    fill(0)
    await takeChosenFiles([saved('Port')])
    expect(tabNames().at(-1)).toBe('Port*')
    expect(tabNames()).toHaveLength(MAX_TABS)
  })
})

describe('while the diagrams of a drop are opened', () => {
  it('a line says so where a file of another tool is read, and Esc ends the drop before its next file', async () => {
    openChanged('Mine')
    let line: string[] = []
    const seq = reads('seq', () => {
      line = said()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      return made('Seq')
    })
    await takeChosenFiles([text('a.seq'), saved('Port'), saved('Quay')], among(seq))
    expect(line).toEqual(['Opening 3 diagram files. Esc stops.'])
    expect(tabNames()).toEqual(['Mine', 'Seq*'])
    expect(said()).toEqual(['Opened 1 diagram. Stopped: 2 diagram files were not opened.'])
  })

  it('ends before its next file once presenting has begun', async () => {
    openChanged('Mine')
    const seq = reads('seq', () => {
      useUI.setState({ presenting: true })
      return made('Seq')
    })
    await takeChosenFiles([text('a.seq'), saved('Port')], among(seq))
    expect(tabNames()).toEqual(['Mine', 'Seq*'])
  })

  it('takes no other drop, and says that nothing of it was opened or added', async () => {
    openChanged('Mine')
    const both = Promise.all([takeChosenFiles([saved('Port'), saved('Quay')]), takeChosenFiles([saved('Lock'), saved('Weir')])])
    await both
    expect(tabNames()).toEqual(['Mine', 'Port', 'Quay*'])
    expect(said()).toContain(WHILE_OPENING)
  })
})
