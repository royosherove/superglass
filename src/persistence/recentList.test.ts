// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { showPicked } from './files'
import { loadSample } from '../samples'
import { forgetRecent, initPersistence, openFromFile, openFromText, pausePersistence, recentDiagrams, reopenPrevious, shutdownPersistence, startNewDocument, useKeeping } from './index'
import { forgetWorkspaceDiagram, noteWorkspaceDiagram, noteWorkspaceLeft } from './opened'
import { putPractice } from './practice'
import { clearRecentList, openRecentRow, RECENT_ROWS, recentRows } from './recentList'
import type { RecentRow } from './recentList'
import { autosaved, diagram, diskFile, edit, jsonFile, labels, openDocument, recordToasts, storedRecent, visit } from './testing/app'
import { STRANGERS_NAME_ALONE, STRANGERS_NAME_LABEL, strangersName, TURNS_OR_BREAKS } from '../testing/strangersName'

/** The stand-in examples, and one whose document goes by the name the examples list it under, as the real ones do. */
vi.mock('../samples', async () => {
  const { diagram, fakeSamplesModule } = await import('./testing/app')
  const fake = fakeSamplesModule()
  return {
    ...fake,
    SAMPLES: [...fake.SAMPLES, { id: 'pipeline', name: 'Event pipeline', description: 'A third example.' }],
    loadSample: (id: string) => (id === 'pipeline' ? diagram('Event pipeline') : fake.loadSample(id)),
  }
})

/** A person's own diagram that goes by the name of a built-in example. */
function ownEventPipeline(): ArchDocument {
  const doc = diagram('Event pipeline')
  doc.nodes.n_api.label = 'My own Dev'
  return doc
}

/** The browser's database for handles, played by a map: jsdom has none. Reading a file again is the real thing. */
const shelf = vi.hoisted(() => new Map<string, FileSystemFileHandle>())
vi.mock('./handles', async (original) => ({
  ...(await original<typeof import('./handles')>()),
  keepHandle: async (id: string, handle: FileSystemFileHandle) => Boolean(shelf.set(id, handle)),
  handleOf: async (id: string) => shelf.get(id) ?? null,
  dropHandle: async (id: string) => void shelf.delete(id),
}))

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
  shelf.clear()
  visit()
  // Every test starts as a first visit does: the "Welcome example" open, nothing stored.
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  noteWorkspaceLeft()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const minutesPass = (minutes: number): void => void vi.setSystemTime(Date.now() + minutes * 60_000)

/** The list as a person reads it: each row's place among the commands, its name and its second line. */
const said = (): Array<[number | null, string, string]> => recentRows().map((row) => [row.slot, row.name, row.detail])

const rowOf = (name: string): RecentRow => {
  const row = recentRows().find((candidate) => candidate.name === name && candidate.slot !== null)
  if (!row) throw new Error(`No row that opens "${name}": ${JSON.stringify(said())}`)
  return row
}

/** No workspace is asked for in a test that has none. */
const noWorkspace = async (): Promise<boolean> => {
  throw new Error('No workspace diagram was to be opened.')
}

const choose = (name: string): Promise<void> => openRecentRow(rowOf(name), noWorkspace)

/** "Open diagram" in a browser that hands out no handle: the file's name is all that is known of it. */
const openFile = (name: string): Promise<void> => openFromFile(jsonFile(`${name}.superglass.json`, serializeDocument(diagram(name))))

/** "Open diagram" where the browser gives a handle to the file on disk that holds `doc`. */
async function openFromDisk(doc: ArchDocument, fileName = `${doc.name}.superglass.json`) {
  const disk = diskFile(fileName, serializeDocument(doc))
  await showPicked({ file: await disk.handle.getFile(), handle: disk.handle })
  // The handle is on its shelf a moment later, and the reference says so.
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('superglass.opened.v1') ?? '[]')[0]).toMatchObject({ place: disk.name, handle: true }))
  return disk
}

describe('the rows of File, Recent diagrams, in the browser alone', () => {
  it('lists the diagram on the stage first, as the open one, and nothing else on a first visit', () => {
    expect(recentRows()).toEqual([{ key: 'open', slot: null, name: 'Welcome example', detail: 'in this browser · open now', opens: null }])
  })

  it('lists a file from the moment it is opened, the newest first, each with where it lives and when it was open', async () => {
    await openFile('Alpha')
    expect(said()).toEqual([
      [null, 'Alpha', 'Alpha.superglass.json · open now'],
      [1, 'Welcome example', 'in this browser · just now'],
    ])
    minutesPass(2)
    await openFile('Beta')
    minutesPass(3)
    expect(said()).toEqual([
      [null, 'Beta', 'Beta.superglass.json · open now'],
      [1, 'Alpha', 'copy of Alpha.superglass.json · 12:02'],
      [2, 'Welcome example', 'in this browser · 12:00'],
    ])
  })

  it('says a file’s name in a row as a label says it, on one line and cut, with no marks around it: the open file’s row and the row of a copy', async () => {
    await openFromFile(jsonFile(strangersName('.superglass.json'), serializeDocument(diagram('Alpha'))))
    expect(said()[0]).toEqual([null, 'Alpha', `${STRANGERS_NAME_LABEL} · open now`])
    await openFile('Beta')
    expect(rowOf('Alpha').detail).toBe(`copy of ${STRANGERS_NAME_LABEL} · just now`)
    expect(said().map(([, , detail]) => detail).join(' ')).not.toMatch(TURNS_OR_BREAKS)
  })

  it('says “a file” in the row of a file whose name shows nothing', async () => {
    await openFromFile(jsonFile('\u202e \u2028', serializeDocument(diagram('Alpha'))))
    expect(said()[0]).toEqual([null, 'Alpha', 'a file · open now'])
  })

  it('opens the copy this browser kept when a row is chosen, says of the open one that it is no longer in its file, and the one that was open takes its place on the list', async () => {
    await openFile('Alpha')
    minutesPass(1)
    await openFile('Beta')
    minutesPass(1)
    expect(rowOf('Alpha')).toMatchObject({ detail: 'copy of Alpha.superglass.json · 12:01', opens: { from: 'kept' } })
    await choose('Alpha')
    expect(openDocument().name).toBe('Alpha')
    expect(said().slice(0, 2)).toEqual([
      [null, 'Alpha', 'in this browser · open now'],
      [1, 'Beta', 'copy of Beta.superglass.json · just now'],
    ])
    expect(toasts.matching(/^Reopened "Alpha"\./)).toHaveLength(1)
  })

  it('names a diagram once: the copy this browser keeps of the file that is open again is no second row', async () => {
    const beta = jsonFile('Beta.superglass.json', serializeDocument(diagram('Beta')))
    await openFromFile(beta)
    minutesPass(1)
    await openFile('Alpha')
    minutesPass(1)
    // "Open diagram" of the same file once more, while its copy is on the list.
    await openFromFile(beta)
    expect(recentDiagrams().map((kept) => kept.name)).toContain('Beta')
    expect(said().map(([, name]) => name)).toEqual(['Beta', 'Alpha', 'Welcome example'])
  })

  it('says of a built-in example that nobody changed that it is an example, and never of a diagram that only goes by an example’s name', () => {
    // As the examples browser puts one on the stage: built anew, with ids of its own.
    useDoc.getState().setDocument(loadSample('pipeline')!)
    expect(said()[0]).toEqual([null, 'Event pipeline', 'example · open now'])
    openFromText(serializeDocument(ownEventPipeline()))
    expect(said().slice(0, 2)).toEqual([
      [null, 'Event pipeline', 'in this browser · open now'],
      [1, 'Event pipeline', 'example · just now'],
    ])
    // An example that was changed is the person's own.
    reopenPrevious()
    edit('Mine on the example')
    expect(said()[0]).toEqual([null, 'Event pipeline', 'not saved · open now'])
  })

  it('names a built-in example once, however often it was opened and left as the examples give it, and keeps one copy of it', () => {
    // As the examples browser puts one on the stage: built anew, with ids of its own, each time.
    const browseToExample = (): void => useDoc.getState().setDocument(loadSample('pipeline')!)
    browseToExample()
    openFromText(serializeDocument(diagram('Mine')))
    browseToExample()
    // The copy from the first time is no second row of the example on the stage.
    expect(said().map(([, name]) => name)).toEqual(['Event pipeline', 'Mine', 'Welcome example'])
    openFromText(serializeDocument(diagram('Mine too')))
    expect(said().map(([, name]) => name)).toEqual(['Mine too', 'Event pipeline', 'Mine', 'Welcome example'])
    expect(storedRecent().filter((kept) => kept.name === 'Event pipeline')).toHaveLength(1)
  })

  it('leaves an empty diagram off the list: it is nothing to come back to', async () => {
    await openFile('Alpha')
    useDoc.getState().setDocument({ ...diagram('Blank'), nodes: {}, edges: {} })
    expect(said().map(([, name]) => name)).toEqual(['Alpha', 'Welcome example'])
  })

  it('keeps work that was never saved as a row of its own, which opens that work and nothing else', async () => {
    await openFile('Alpha')
    edit('Drawn and not saved')
    await openFile('Beta')
    expect(said().slice(0, 2)).toEqual([
      [null, 'Beta', 'Beta.superglass.json · open now'],
      [1, 'Alpha', 'not saved · just now'],
    ])
    expect(rowOf('Alpha').opens).toEqual({ from: 'kept', id: recentDiagrams()[0].id })
    await choose('Alpha')
    expect(labels()).toContain('Drawn and not saved')
    expect(useDoc.getState().dirty).toBe(true)
    // And the safety net is what it was: the previous diagram comes back by its own command.
    reopenPrevious()
    expect(openDocument().name).toBe('Beta')
  })

  it('keeps no list in a session that keeps nothing, until another diagram takes the example’s place', async () => {
    shutdownPersistence()
    visit('?sample=tiny')
    initPersistence()
    expect(recentRows()).toEqual([])
    await openFile('Alpha')
    expect(said()[0]).toEqual([null, 'Alpha', 'Alpha.superglass.json · open now'])
  })
})

describe('a tutorial’s practice session', () => {
  it('keeps no list: not the practice drawing on its stage, nor what this browser opened before', async () => {
    await openFile('Alpha')
    shutdownPersistence()
    visit('?tutorial=first-steps')
    initPersistence()
    expect(putPractice(diagram('Practice drawing'))).toBe(true)
    expect(recentRows()).toEqual([])
    // And it leaves what the browser lists as it was, for the next session.
    expect(JSON.parse(localStorage.getItem('superglass.opened.v1')!)).toMatchObject([{ place: 'Alpha.superglass.json' }])
  })
})

describe('a file the browser gave a handle to', () => {
  it('is read again from disk as it is now, and is the diagram’s file again', async () => {
    const alpha = diagram('Alpha')
    const disk = await openFromDisk(alpha)
    minutesPass(1)
    await openFile('Beta')
    // The file changes on disk while another diagram is open.
    disk.contents = serializeDocument({ ...alpha, nodes: { ...alpha.nodes, n_api: { ...alpha.nodes.n_api, label: 'Changed on disk' } } })
    expect(rowOf('Alpha')).toMatchObject({ detail: 'Alpha.superglass.json · just now', opens: { from: 'file', place: 'Alpha.superglass.json', kept: true } })
    await choose('Alpha')
    expect(labels()).toContain('Changed on disk')
    expect(useKeeping.getState().fileName).toBe('Alpha.superglass.json')
    expect(toasts.messages()).toContain('Opened “Alpha.superglass.json”.')
    // The copy from before the file changed is still kept, and is no second row of the diagram on the stage.
    expect(recentDiagrams().map((kept) => kept.name)).toContain('Alpha')
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toEqual(['Alpha: Alpha.superglass.json · open now', 'Beta: copy of Beta.superglass.json · just now', 'Welcome example: in this browser · 12:00'])
  })

  it('says the name of a file that is read again as a label says it, with a copy kept and with none, and opens the file by its name as it came', async () => {
    const disk = await openFromDisk(diagram('Alpha'), strangersName('.superglass.json'))
    await openFile('Beta')
    expect(rowOf('Alpha')).toMatchObject({ detail: `${STRANGERS_NAME_LABEL} · just now`, opens: { from: 'file', place: disk.name, kept: true } })
    forgetRecent(recentDiagrams()[0].id)
    expect(rowOf('Alpha')).toMatchObject({ detail: `${STRANGERS_NAME_LABEL} · just now`, opens: { from: 'file', place: disk.name, kept: false } })
  })

  it('falls back to the copy this browser kept when the file is gone, and says which it opened', async () => {
    const disk = await openFromDisk(diagram('Alpha'))
    await openFile('Beta')
    disk.handle.getFile = async () => {
      throw new DOMException('The file is gone.', 'NotFoundError')
    }
    await choose('Alpha')
    expect(openDocument().name).toBe('Alpha')
    expect(toasts.messages()).toContain('“Alpha.superglass.json” could not be read again, so this is the copy this browser kept.')
    // The file is gone for good: the copy is the diagram now, and no second row names the file.
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toEqual(['Alpha: in this browser · open now', 'Beta: copy of Beta.superglass.json · just now', 'Welcome example: in this browser · just now'])
  })

  it('keeps the file’s row when the person says no to the browser’s question: the copy opens, and the next press may allow the file', async () => {
    const disk = await openFromDisk(diagram('Alpha'))
    await openFile('Beta')
    Object.assign(disk.handle, { queryPermission: async () => 'prompt', requestPermission: async () => 'denied' })
    await choose('Alpha')
    expect(toasts.messages()).toContain('“Alpha.superglass.json” could not be read again, so this is the copy this browser kept.')
    await openFile('Gamma')
    expect(rowOf('Alpha').opens).toMatchObject({ from: 'file', place: 'Alpha.superglass.json' })
  })

  it('says that the file could not be read when no copy is kept either, and its row goes', async () => {
    const disk = await openFromDisk(diagram('Alpha'))
    await openFile('Beta')
    forgetRecent(recentDiagrams()[0].id)
    expect(rowOf('Alpha').opens).toMatchObject({ from: 'file', kept: false })
    disk.handle.getFile = async () => {
      throw new DOMException('The file is gone.', 'NotFoundError')
    }
    await choose('Alpha')
    expect(openDocument().name).toBe('Beta')
    expect(toasts.matching(/^“Alpha\.superglass\.json” could not be read again: the file is gone/)).toHaveLength(1)
    expect(said().map(([, name]) => name)).not.toContain('Alpha')
  })

  it('names the file that could not be read again as a sentence says the one file that it names, with a copy kept and with none', async () => {
    const disk = await openFromDisk(diagram('Alpha'), strangersName('.superglass.json'))
    await openFile('Beta')
    disk.handle.getFile = async () => {
      throw new DOMException('The file is gone.', 'NotFoundError')
    }
    await choose('Alpha')
    expect(toasts.messages()).toContain(`${STRANGERS_NAME_ALONE} could not be read again, so this is the copy this browser kept.`)
    const gone = await openFromDisk(diagram('Gamma'), strangersName('.superglass.json'))
    await openFile('Beta')
    forgetRecent(recentDiagrams().find((kept) => kept.name === 'Gamma')!.id)
    gone.handle.getFile = disk.handle.getFile
    await choose('Gamma')
    expect(toasts.messages()).toContain(`${STRANGERS_NAME_ALONE} could not be read again: the file is gone, or the browser may not read it. Open it with File, Open diagram.`)
  })

  it('lists no file whose copy is gone when the browser gave no handle: nothing could open it', async () => {
    await openFile('Alpha')
    await openFile('Beta')
    forgetRecent(recentDiagrams()[0].id)
    expect(said().map(([, name]) => name)).toEqual(['Beta', 'Welcome example'])
  })
})

describe('on the local server', () => {
  const line = (name: string) => diagram(`${name} line`)

  /**
   * What the link to the server does as it opens a workspace diagram (`open` of src/remote/sync.ts).
   *
   * @param leaving what whoever asked for the diagram has done the moment before it takes the stage
   */
  function linkTo(place: string, leaving?: () => void): void {
    const doc = line(place)
    pausePersistence()
    leaving?.()
    noteWorkspaceDiagram(doc.id, doc.name, place, () => {})
    useDoc.getState().setDocument(doc)
  }

  it('lists the workspace’s diagrams this browser opened beside what the browser keeps: the same list as in a tab of its own', async () => {
    await openFile('Alpha')
    for (const place of ['alpha', 'beta', 'gamma']) {
      minutesPass(1)
      linkTo(place)
    }
    expect(said()).toEqual([
      [null, 'gamma line', 'workspace · open now'],
      [1, 'beta line', 'workspace · 12:02'],
      // The file's diagram, which the browser keeps as the one a new tab opens with, left the stage for alpha.
      [2, 'Alpha', 'copy of Alpha.superglass.json · 12:01'],
      [3, 'alpha line', 'workspace · 12:01'],
      [4, 'Welcome example', 'in this browser · 12:00'],
    ])
    expect(JSON.parse(localStorage.getItem('superglass.opened.workspace.v1')!).map((entry: { place: string }) => entry.place)).toEqual(['gamma', 'beta', 'alpha'])
  })

  /** The link as a row asks for it: it puts the workspace's diagram on the stage by its own road. */
  const theLink = vi.fn(async (place: string, leaving: () => void) => {
    linkTo(place, leaving)
    return true
  })

  it('asks the workspace for the diagram as it is now, and puts away what was on the stage as after any replacement', async () => {
    linkTo('alpha')
    linkTo('beta')
    edit('Not sent to the workspace yet')
    await openRecentRow(rowOf('alpha line'), theLink)
    expect(theLink).toHaveBeenCalledWith('alpha', expect.any(Function))
    expect(openDocument().name).toBe('alpha line')
    // The drawing that was on the stage is kept with what was never saved, and the person is told.
    expect(recentDiagrams()[0]).toMatchObject({ name: 'beta line', unsaved: true, where: 'stored' })
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toContain('beta line: not saved · just now')
    expect(toasts.messages()).toContain('The diagram you were working on is kept: File, Reopen previous.')
  })

  it('writes a change that still waits to the browser’s own copy before a workspace diagram takes the stage, as in any replacement', async () => {
    noteWorkspaceDiagram('d_alpha', 'alpha line', 'alpha', () => {})
    noteWorkspaceLeft()
    await openFile('Beta')
    edit('Drawn a moment ago')
    const before = autosaved()
    expect(before ? labels(before) : []).not.toContain('Drawn a moment ago')
    await openRecentRow(rowOf('alpha line'), theLink)
    expect(openDocument().name).toBe('alpha line')
    expect(labels(autosaved()!)).toContain('Drawn a moment ago')
  })

  it('loses no drawing that was never saved when a workspace diagram is opened from the list, however many times', async () => {
    linkTo('alpha')
    linkTo('beta')
    // A new drawing in the tab, never saved, then left for a file: the browser's copy of it is the only one.
    useDoc.getState().setDocument(diagram('Sketch'))
    edit('Drawn and never saved')
    await openFile('Gamma')
    expect(recentDiagrams().map((kept) => [kept.name, kept.where])).toContainEqual(['Sketch', 'stored'])
    await openRecentRow(rowOf('alpha line'), theLink)
    await openRecentRow(rowOf('beta line'), theLink)
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toContain('Sketch: not saved · just now')
    await choose('Sketch')
    expect(labels()).toContain('Drawn and never saved')
  })

  it('says so when a diagram is no longer in the workspace, and its row goes; nothing is put away for it', async () => {
    linkTo('alpha')
    linkTo('beta')
    // As the link answers for a diagram that is gone: it takes the reference off, then says no.
    await openRecentRow(rowOf('alpha line'), async (place) => {
      forgetWorkspaceDiagram(place)
      return false
    })
    // The link says that it is gone: the list has no second sentence for the same thing.
    expect(toasts.messages()).toEqual([])
    expect(said()).toEqual([[null, 'beta line', 'workspace · open now']])
    expect(openDocument().name).toBe('beta line')
  })

  it('keeps the row of a diagram that could not be opened for another reason, and says that it stays', async () => {
    linkTo('alpha')
    linkTo('beta')
    await openRecentRow(rowOf('alpha line'), async () => false)
    expect(toasts.messages()).toContain('"alpha line" could not be opened from the workspace just now. It stays on the list of recent diagrams.')
    expect(said().map(([, name]) => name)).toEqual(['beta line', 'alpha line'])
  })
})

describe('the length of the list, and clearing it', () => {
  it('has ten rows at the most, and what the browser keeps whole is always among them', async () => {
    await openFile('Alpha')
    for (let n = 1; n <= RECENT_ROWS + 3; n++) {
      minutesPass(1)
      noteWorkspaceDiagram(`d_${n}`, `Line ${n}`, `line-${n}`, () => {})
    }
    noteWorkspaceLeft()
    const names = said().map(([, name]) => name)
    expect(names).toHaveLength(RECENT_ROWS)
    expect(names[0]).toBe('Alpha')
    expect(names).toContain('Welcome example')
    expect(recentRows().map((row) => row.slot)).toEqual([null, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('has a command for every row that opens something, also when the stage holds an empty diagram, which is no row: no row stands past the last command', () => {
    for (let n = 1; n <= RECENT_ROWS + 3; n++) {
      minutesPass(1)
      noteWorkspaceDiagram(`d_${n}`, `Line ${n}`, `line-${n}`, () => {})
    }
    noteWorkspaceLeft()
    startNewDocument()
    expect(recentRows().map((row) => row.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('clears what can be had again and keeps what this browser alone holds, and says so', async () => {
    await openFromDisk(diagram('Alpha'))
    minutesPass(1)
    edit('Drawn and not saved')
    await openFile('Beta')
    minutesPass(1)
    await openFile('Gamma')
    // The file on disk and the work that was never saved to it are two things: each has its row.
    expect(said()).toEqual([
      [null, 'Gamma', 'Gamma.superglass.json · open now'],
      [1, 'Beta', 'copy of Beta.superglass.json · just now'],
      [2, 'Alpha', 'not saved · 12:01'],
      [3, 'Welcome example', 'in this browser · 12:00'],
      [4, 'Alpha', 'Alpha.superglass.json · 12:00'],
    ])
    clearRecentList()
    // "Welcome example" is in no file and goes by no example's name here: this browser's copy is the only one.
    expect(said()).toEqual([
      [null, 'Gamma', 'Gamma.superglass.json · open now'],
      [1, 'Alpha', 'not saved · 12:01'],
      [2, 'Welcome example', 'in this browser · 12:00'],
    ])
    expect(shelf.size).toBe(0)
    expect(toasts.messages()).toContain('The list of recent diagrams is cleared. Work that was never saved to a file stays.')
  })

  it('clears the copy of a built-in example that nobody changed, which can be had again, and says nothing of what stays when nothing does', async () => {
    useDoc.getState().setDocument(loadSample('pipeline')!)
    forgetRecent(recentDiagrams()[0].id)
    await openFile('Gamma')
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toContain('Event pipeline: example · just now')
    clearRecentList()
    expect(said()).toEqual([[null, 'Gamma', 'Gamma.superglass.json · open now']])
    expect(toasts.messages()).toContain('The list of recent diagrams is cleared.')
  })

  it('never clears a person’s own diagram that goes by the name of a built-in example: it is in no file, and comes back whole', async () => {
    forgetRecent(recentDiagrams()[0]?.id ?? '')
    openFromText(serializeDocument(ownEventPipeline()))
    forgetRecent(recentDiagrams()[0].id)
    minutesPass(1)
    await openFile('Gamma')
    expect(said().map(([, name, detail]) => `${name}: ${detail}`)).toContain('Event pipeline: in this browser · just now')
    clearRecentList()
    expect(said().map(([, name]) => name)).toEqual(['Gamma', 'Event pipeline'])
    await choose('Event pipeline')
    expect(labels()).toContain('My own Dev')
  })

  it('leaves the place the open diagram lives in on the list when it is cleared: once it is left its row names its file, which is read again', async () => {
    const beta = diagram('Beta')
    const disk = await openFromDisk(beta)
    clearRecentList()
    expect(shelf.size).toBe(1)
    minutesPass(1)
    await openFile('Gamma')
    disk.contents = serializeDocument({ ...beta, nodes: { ...beta.nodes, n_api: { ...beta.nodes.n_api, label: 'Changed on disk' } } })
    expect(rowOf('Beta')).toMatchObject({ detail: 'Beta.superglass.json · just now', opens: { from: 'file' } })
    await choose('Beta')
    expect(labels()).toContain('Changed on disk')
  })
})
