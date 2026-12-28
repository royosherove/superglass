import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { LinkAddress } from '../../model/linkAddress'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ID } from '../../model/types'
import { openDiagramOf } from '../../scene/diagramTransition'
import { addressesAreAskedBy } from '../../scene/linkFollower'
import { handToTheStage } from '../../scene/readersStage'
import { useDoc } from '../../store/docStore'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'
import { goInsideByPress } from './goInside'

vi.mock('../../scene/diagramTransition', () => ({ openDiagramOf: vi.fn(async () => true) }))
/** Whether the stage is a reader's: the stage of the app, unless a row says so. */
const stage = vi.hoisted(() => ({ readers: false }))
vi.mock('../../scene/readersStage', async (theStages) => ({ ...(await theStages<typeof import('../../scene/readersStage')>()), stageIsAReaders: () => stage.readers }))

const ADDRESS = 'https://diagrams.example/team/payments.superglass.json'
const asked = vi.fn<(address: LinkAddress, shape: ID) => void>()

/** A drawing with a Diagram shape linked as given, the same shape with a diagram inside it, and a plain shape. */
function show(linkedDiagram?: string): void {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  doc.nodes.sheet = { ...createNode({ layerId, id: 'sheet', concept: LINKED_DIAGRAM_CONCEPT }), ...(linkedDiagram === undefined ? {} : { linkedDiagram }) }
  doc.nodes.holds = { ...createNode({ layerId, id: 'holds', concept: LINKED_DIAGRAM_CONCEPT }), linkedDiagram: ADDRESS, explodesTo: 'd_inside' }
  doc.nodes.plain = createNode({ layerId, id: 'plain' })
  useDoc.getState().setDocument(doc)
}

beforeEach(() => {
  asked.mockClear()
  vi.mocked(openDiagramOf).mockClear()
  addressesAreAskedBy(asked)
  stage.readers = false
  handToTheStage({ goesInside: undefined })
})

describe('a person’s own press to go inside a shape', () => {
  it('asks about the address of a Diagram shape that links to the web, hands on which shape was pressed, and goes nowhere', async () => {
    show(ADDRESS)
    expect(await goInsideByPress('sheet')).toBe(false)
    expect(asked.mock.calls).toEqual([[{ address: ADDRESS, host: 'diagrams.example' }, 'sheet']])
    expect(openDiagramOf).not.toHaveBeenCalled()
  })

  it('asks whatever the handler says of making a diagram inside', async () => {
    show(ADDRESS)
    await goInsideByPress('sheet', { create: false })
    expect(asked).toHaveBeenCalledTimes(1)
    expect(openDiagramOf).not.toHaveBeenCalled()
  })

  it('asks about the address as it is kept, however the document spells it', async () => {
    show('  HTTPS://Diagrams.Example/team/payments.superglass.json#top ')
    await goInsideByPress('sheet')
    expect(asked.mock.calls).toEqual([[{ address: ADDRESS, host: 'diagrams.example' }, 'sheet']])
  })

  it.each([
    ['a Diagram shape that links to a diagram of the workspace', 'sheet', 'payments.superglass.json'],
    ['a Diagram shape with no link', 'sheet', undefined],
    ['a Diagram shape whose address is not taken', 'sheet', 'https://localhost/d.json'],
    ['a Diagram shape whose link is no https address', 'sheet', 'http://diagrams.example/d.json'],
    ['a Diagram shape with a diagram inside it, which opens that one', 'holds', ADDRESS],
    ['any other shape', 'plain', ADDRESS],
    ['a shape that is not there', 'gone', ADDRESS],
  ])('goes on as before for %s: nobody is asked', async (_what, id, link) => {
    show(link)
    expect(await goInsideByPress(id)).toBe(true)
    expect(vi.mocked(openDiagramOf).mock.calls).toEqual([[id, { fromStart: true }]])
    expect(asked).not.toHaveBeenCalled()
  })

  it('hands on what the handler handed over, with the word that shows the diagram from its start view', async () => {
    show('payments.superglass.json')
    await goInsideByPress('plain', { create: false })
    expect(vi.mocked(openDiagramOf).mock.calls).toEqual([['plain', { create: false, fromStart: true }]])
  })

  it.each([
    ['a shape with a diagram inside it', 'holds', undefined],
    ['a shape for which the handler asks a diagram to be made', 'plain', { create: true }],
    ['a Diagram shape that links to the web', 'sheet', { create: false }],
    ['a shape that is not there', 'gone', undefined],
  ])('on the stage of a reader the way in that was handed to the stage answers, and nothing else does, for %s', async (_what, id, said) => {
    show(ADDRESS)
    stage.readers = true
    const wayIn = vi.fn(async () => true)
    handToTheStage({ goesInside: wayIn })
    expect(await goInsideByPress(id, said)).toBe(true)
    expect(wayIn.mock.calls).toEqual([[id]])
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
  })

  it('on the stage of a reader that was handed no way in a press opens nothing and asks nobody', async () => {
    show(ADDRESS)
    stage.readers = true
    expect(await Promise.all(['holds', 'plain', 'sheet'].map((id) => goInsideByPress(id, { create: true })))).toEqual([false, false, false])
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
  })

  it('on the stage of the app a way in that was handed is not asked', async () => {
    show(ADDRESS)
    const wayIn = vi.fn(async () => false)
    handToTheStage({ goesInside: wayIn })
    expect(await goInsideByPress('plain')).toBe(true)
    expect(wayIn).not.toHaveBeenCalled()
  })
})

/** A line that takes a whole module, whatever is in it: by a star, by passing all of it on, or by loading it when it runs. */
const takesAll = (takes: string): boolean => takes === '' || takes.startsWith('*')

/** The files of the app, tests apart, that take `name` from the module `from`, by its name or with the whole module. */
function importersOf(name: string, from: string): string[] {
  const named = new RegExp(`\\b${name}\\b`)
  return sourcesOf('src').filter((file) => importsOf(file).some((line) => fileOf(line.from, file) === from && (named.test(line.takes) || takesAll(line.takes))))
}

describe('who hands the word that shows a diagram from its start view', () => {
  const says = (file: string, word: RegExp): boolean => word.test(readFileSync(file, 'utf8'))

  it('is this door in the app and the way in of a reader in the embedded viewer: of the files that name `openDiagramOf`, the word stands in the function’s own and in those two', () => {
    const named = sourcesOf('src').filter((file) => says(file, /\bopenDiagramOf\b/))
    expect(named).toEqual(expect.arrayContaining(['src/remote/uiActions.ts', 'src/export/video.ts', 'src/factory/runStore.ts', 'src/scene/diagramWay.ts']))
    expect(named.filter((file) => says(file, /\bfromStart\b/))).toEqual(['src/embed/viewer/wayInside.ts', 'src/scene/diagramTransition.ts', 'src/ui/linked/goInside.ts'])
  })

  it('is handed as true by this door, and by its name alone by the way in of a reader, where it is true unless the block asks a view: by no other file of the app, whatever it calls', () => {
    expect(sourcesOf('src').filter((file) => says(file, /\bfromStart(:\s*true\b|\s*[,}])/))).toEqual(['src/embed/viewer/wayInside.ts', 'src/ui/linked/goInside.ts'])
  })
})

describe('who writes the link of a shape', () => {
  it('is one function, which the options of the shape and the question about a linked address name, and no other file', () => {
    expect(importersOf('setLink', 'src/ui/linked/setLink.ts')).toEqual(['src/ui/inspector/LinkedDiagram.tsx', 'src/ui/linked/LinkedQuestion.tsx'])
  })

  it('is the one file of the app that assigns or removes the link of a shape, beside the reader of a file and the reader of an operation, which takes no address', () => {
    const writes = /\.linkedDiagram\s*=(?!=)|\bdelete\s+[\w.]+\.linkedDiagram\b/
    expect(sourcesOf('src').filter((file) => writes.test(readFileSync(file, 'utf8')))).toEqual(['src/api/linkSentForShape.ts', 'src/model/validate.ts', 'src/ui/linked/setLink.ts'])
  })
})

describe('who may open the question', () => {
  it('is the ten handlers of a person’s own press and nobody else', () => {
    expect(importersOf('goInsideByPress', 'src/ui/linked/goInside.ts')).toEqual([
      'src/commands/defs/diagrams.ts',
      'src/embed/build/noStageHands.ts',
      'src/scene/interaction/controller.ts',
      'src/scene/miniature/press.ts',
      'src/scene/nodes/NodeBadge.tsx',
      'src/ui/docTabs/tabByClick.ts',
      'src/ui/factory/story/recording.ts',
      'src/ui/inside/insideMenu.ts',
      'src/ui/inspector/quickActions.ts',
      'src/ui/whatIs/InsideRow.tsx',
    ])
  })

  it('is asked through the seam by that one function alone, and said once, as the commands load', () => {
    expect(importersOf('askAboutAddress', 'src/scene/linkFollower.ts')).toEqual(['src/ui/linked/goInside.ts'])
    expect(importersOf('addressesAreAskedBy', 'src/scene/linkFollower.ts')).toEqual(['src/commands/defs/diagrams.ts'])
  })

  it('is answered by the one who asks the server for the kept copy first: the commands name it, and the question itself for an address a host named', () => {
    expect(importersOf('goKept', 'src/ui/linked/kept.ts')).toEqual(['src/commands/defs/diagrams.ts', 'src/ui/linked/LinkedQuestion.tsx'])
  })

  it('is opened where no copy is kept, and by nobody else', () => {
    expect(importersOf('askAbout', 'src/ui/linked/ask.ts')).toEqual(['src/ui/linked/kept.ts'])
    expect(importersOf('useLinkedQuestion', 'src/ui/linked/ask.ts')).toEqual(['src/ui/linked/LinkedQuestion.tsx'])
  })

  it('is the one place that sends a request: the kept copy is asked for at the press, the download by the question alone', () => {
    expect(importersOf('askLinked', 'src/remote/linked.ts')).toEqual(['src/ui/linked/check.ts', 'src/ui/linked/download.ts', 'src/ui/linked/kept.ts'])
    expect(importersOf('downloadCopy', 'src/ui/linked/download.ts')).toEqual(['src/ui/linked/LinkedQuestion.tsx'])
    expect(sourcesOf('src').filter((file) => readFileSync(file, 'utf8').includes('/api/linked'))).toEqual(['src/remote/linked.ts'])
  })

  it('has a check for changes, an update and the way back sent by one file, whose three doors the commands alone open, and a fourth that going inside alone opens', () => {
    expect(importersOf('askLinkedCheck', 'src/remote/linked.ts')).toEqual(['src/ui/linked/check.ts'])
    for (const door of ['checkByPress', 'takeUpdate', 'takePrevious']) expect(importersOf(door, 'src/ui/linked/check.ts')).toEqual(['src/commands/defs/diagrams.ts'])
    // The check that the app makes by itself begins behind a kept copy that a person's press opened, and only where one is due.
    expect(importersOf('checkBehind', 'src/ui/linked/check.ts')).toEqual(['src/ui/linked/kept.ts'])
    expect(importersOf('checkIsDue', 'src/ui/linked/checkDue.ts')).toEqual(['src/ui/linked/check.ts'])
    // A row of the shape's own menu runs the command: the menu itself names none of the three doors.
    expect(importsOf('src/scene/overlay/contextMenu.ts').filter((line) => line.from.includes('ui/linked/check'))).toEqual([])
  })

  it('has the yes to checks that the app makes by itself given by a download that the person said yes to, and switched by the press of one command', () => {
    expect(importersOf('switchYes', 'src/ui/linked/standingYes.ts')).toEqual(['src/commands/defs/diagrams.ts'])
    expect(importersOf('setYes', 'src/ui/linked/standingYes.ts')).toEqual(['src/ui/linked/download.ts', 'src/ui/linked/forget.ts'])
  })

  it('has a forget sent by one file, by one door that the answer of its question alone opens; the command and the list of the kept copies alone open that question', () => {
    expect(importersOf('askLinkedForget', 'src/remote/linked.ts')).toEqual(['src/ui/linked/forget.ts'])
    expect(importersOf('forgetByAnswer', 'src/ui/linked/forget.ts')).toEqual(['src/ui/linked/ForgetQuestion.tsx'])
    expect(importersOf('askToForget', 'src/ui/linked/forget.ts')).toEqual(['src/commands/defs/diagrams.ts', 'src/ui/linked/KeptList.tsx'])
    // What the browser and the page forget with it is forgotten by that door alone.
    expect(importersOf('forgetDownload', 'src/ui/linked/downloaded.ts')).toEqual(['src/ui/linked/forget.ts'])
    expect(importersOf('forgetMet', 'src/ui/linked/opened.ts')).toEqual(['src/ui/linked/forget.ts'])
    // A row of the shape's own menu runs the command: the menu itself names no door of a forget.
    expect(importsOf('src/scene/overlay/contextMenu.ts').filter((line) => line.from.includes('ui/linked/forget'))).toEqual([])
  })

  it('has the list of the kept copies asked for by one file, whose door the command alone opens; the window sends nothing itself', () => {
    expect(importersOf('askLinkedList', 'src/remote/linked.ts')).toEqual(['src/ui/linked/keptCopies.ts'])
    expect(importersOf('openKeptList', 'src/ui/linked/keptCopies.ts')).toEqual(['src/commands/defs/diagrams.ts'])
    expect(importsOf('src/ui/linked/KeptList.tsx').filter((line) => /remote\/linked|forgetByAnswer/.test(`${line.from} ${line.takes}`))).toEqual([])
    // The list reads itself again after a forget: it hears of one from the door of the forget, and from nowhere else.
    expect(importersOf('useForgetsAnswered', 'src/ui/linked/forget.ts')).toEqual(['src/ui/linked/keptCopies.ts'])
  })

  it('keeps the yes in a file that the menu of a shape can read: it names no module of the chat and none that asks a host', () => {
    expect(importsOf('src/ui/linked/standingYes.ts').map((line) => line.from).filter((from) => /agent|remote\/linked|\/check|\/asking/.test(from))).toEqual([])
  })

  it('holds every way of importing: a star, a module passed on whole and a lazy import are read as taking each name', () => {
    expect([takesAll('* as linked'), takesAll('*'), takesAll(''), takesAll('{ askAbout }')]).toEqual([true, true, true, false])
  })

  it('is not named by going into a diagram itself, which programs, films and runs call', () => {
    const lines = importsOf('src/scene/diagramTransition.ts')
    expect(lines.filter((line) => /askAboutAddress|addressesAreAskedBy/.test(line.takes) || line.from.includes('ui/linked'))).toEqual([])
  })
})
