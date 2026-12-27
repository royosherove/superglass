// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { FIRST_DRAWING } from '../../definition/kept/firstDrawing'
import { SECOND_DRAWING } from '../../definition/kept/secondDrawing'
import { UNSEEN_LETTER, UNSEEN_PAIRS, UNSEEN_PAIRS_SAID } from '../../definition/testing'
import { DEFINITION_FILE_END } from '../../definition/write'
import { exportFileName } from '../../export/download'
import { createDocument } from '../../model/defaults'
import { catchDownloads, diskFile, installPickers, recordToasts, removePickers } from '../../persistence/testing/app'
import type { Download } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { definitionCommands } from './commands'
import { definitionFileName, saveDefinition } from './save'
import { MAP_DID_NOT_COME, NOT_READ, SAVE_HINT, SAVE_TITLE } from './saveWords'
import { forgetMap } from './useMap'

const mapComes = vi.hoisted(() => ({ now: true }))
vi.mock('../../definition/map', async (original) => {
  const map = await original<typeof import('../../definition/map')>()
  return { ...map, loadMap: () => (mapComes.now ? map.loadMap() : Promise.reject(new Error('offline'))) }
})

const KEPT = readFileSync(`src/definition/kept/first${DEFINITION_FILE_END}`, 'utf8')
const FILE = 'city-bikes.definition.yaml'
const HOLDS = '6 slots and 1 form'
const PLAIN_SLOT = { op: 'addShape', id: 'plain', concept: 'abstract-slot', label: 'Rentals copy', position: { x: 900, z: 300 } }

function open(ops: readonly object[], name = 'Untitled diagram'): void {
  useDoc.getState().setDocument(applyOps(createDocument(name), ops).doc)
}

describe('saving the drawing as a definition file', () => {
  let toasts: ReturnType<typeof recordToasts>
  let downloads: Download[]

  beforeEach(() => {
    mapComes.now = true
    forgetMap()
    open(FIRST_DRAWING)
    toasts = recordToasts()
    downloads = catchDownloads()
  })

  afterEach(() => {
    toasts.stop()
    removePickers()
    vi.restoreAllMocks()
  })

  it('downloads the kept file under the id of the factory where the browser has no dialog, and says that it was downloaded and how much it holds', async () => {
    await saveDefinition()
    expect(downloads.map((download) => download.name)).toEqual([FILE])
    expect(await downloads[0].text()).toBe(KEPT)
    expect(toasts.all).toEqual([expect.objectContaining({ message: `Downloaded “${FILE}”: ${HOLDS}.`, tone: 'success' })])
  })

  it('downloads the file where the browser may not show its dialog, and says that it was downloaded', async () => {
    const { save } = installPickers({ save: 'SecurityError' })
    await saveDefinition()
    expect(save).toHaveBeenCalledTimes(1)
    expect(downloads.map((download) => download.name)).toEqual([FILE])
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: ${HOLDS}.`])
  })

  it('writes the file that the person chose and no other, and says the name that they gave it', async () => {
    const file = diskFile('ours.yaml')
    const { save } = installPickers({ save: file.handle })
    await saveDefinition()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: FILE }))
    expect(file.writes).toEqual([KEPT])
    expect(downloads).toHaveLength(0)
    expect(toasts.messages()).toEqual([`Saved the definition as “ours.yaml”: ${HOLDS}.`])
  })

  it('counts the standing checks where the file holds them: the second kept drawing is saved to the bytes of its file', async () => {
    open(SECOND_DRAWING)
    const file = diskFile('ours.yaml')
    installPickers({ save: file.handle })
    await saveDefinition()
    expect(file.writes).toEqual([readFileSync(`src/definition/kept/second${DEFINITION_FILE_END}`, 'utf8')])
    expect(toasts.messages()).toEqual(['Saved the definition as “ours.yaml”: 7 slots, 1 form and 2 standing checks.'])
  })

  it('counts one standing check as one', async () => {
    open([...FIRST_DRAWING, { op: 'addShape', id: 'tight', label: 'Gates stay tight', position: { x: 0, z: 600 }, factory: { facts: { check: 'gate-not-looser', 'on-break': 'refuse' } } }])
    await saveDefinition()
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: 6 slots, 1 form and 1 standing check.`])
  })

  it('leaves out a standing check whose value says nothing and the gate that is written with it: the file is the kept one, and the message counts both and says the first', async () => {
    open([
      ...FIRST_DRAWING,
      { op: 'addShape', id: 'binding', concept: 'abstract-gate-binding-change', label: 'Binding gate', position: { x: 900, z: 300 }, factory: { facts: { 'needs.mode': 'human-approves' } } },
      { op: 'addShape', id: 'keeps', concept: 'abstract-slot', label: 'A person decides', position: { x: 0, z: 600 }, factory: { facts: { check: 'person-decides', 'with.when': '~', 'on-break': 'refuse' } } },
    ])
    await saveDefinition()
    expect(await downloads[0].text()).toBe(KEPT)
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: ${HOLDS}. 2 things are not in the file, the first: "Binding gate" is written once a standing check says what a person always decides.`])
  })

  it.each([
    ['how often a standing check runs', [...FIRST_DRAWING, { op: 'addShape', id: 'fresh', label: 'Fresh evidence', position: { x: 300, z: 600 }, factory: { facts: { check: 'evidence-fresh', 'with.max-age': '90 d', every: `{ a${UNSEEN_PAIRS}b }`, 'on-break': 'propose' } } }], '"Fresh evidence": "every"'],
    ['a need of a slot', FIRST_DRAWING.map((op) => ('id' in op && op.id === 'intake' ? { ...op, factory: { facts: { 'needs.max-wait': `{ a${UNSEEN_PAIRS}b }` } } } : op)), '"Intake": "max-wait"'],
  ])('says letters that nobody sees by their numbers where they stand in a key in braces, in %s', async (_, ops, place) => {
    open(ops)
    await saveDefinition()
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: ${HOLDS}. 1 thing is not in the file: ${place} is "{ a${UNSEEN_PAIRS_SAID}b }". The key "a${UNSEEN_PAIRS_SAID}b" has no value.`])
    expect(toasts.messages().join(' ')).not.toMatch(UNSEEN_LETTER)
  })

  it('writes nothing and says nothing where the dialog is closed', async () => {
    installPickers({ save: null })
    await saveDefinition()
    expect(downloads).toHaveLength(0)
    expect(toasts.messages()).toEqual([])
  })

  it('leaves the file as it was where the person does not let it be changed, and says so', async () => {
    const file = diskFile('ours.yaml', 'as it was')
    file.failWith = 'NotAllowedError'
    installPickers({ save: file.handle })
    await saveDefinition()
    expect(file.contents).toBe('as it was')
    expect(downloads).toHaveLength(0)
    expect(toasts.messages()).toEqual(['“ours.yaml” was not changed. Save the definition again to choose where it goes.'])
  })

  it('downloads the file under its own name where the chosen file cannot be written, and says both names', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const file = diskFile('ours.yaml', 'as it was')
    file.failWith = 'NoModificationAllowedError'
    installPickers({ save: file.handle })
    await saveDefinition()
    expect(file.contents).toBe('as it was')
    expect(downloads.map((download) => download.name)).toEqual([FILE])
    expect(toasts.messages()).toEqual([`“ours.yaml” could not be written, so the definition was downloaded as “${FILE}” instead: ${HOLDS}.`])
  })

  it('writes the same file for a drawing with a slot that does not say what it is, and says one more sentence with a count', async () => {
    open([...FIRST_DRAWING, PLAIN_SLOT])
    await saveDefinition()
    expect(await downloads[0].text()).toBe(KEPT)
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: ${HOLDS}. 1 thing is not in the file: "Rentals copy" does not say what it is.`])
  })

  it('says the count and the first of several things that are not in the file', async () => {
    open([...FIRST_DRAWING, PLAIN_SLOT, { ...PLAIN_SLOT, id: 'plain2', label: 'Second copy' }, { op: 'addShape', id: 'note', label: 'A note', position: { x: 0, z: 900 } }])
    await saveDefinition()
    expect(toasts.messages()).toEqual([`Downloaded “${FILE}”: ${HOLDS}. 3 things are not in the file, the first: "Rentals copy" does not say what it is.`])
  })

  it('writes no file for a drawing that holds no slot, and says which shapes are slots', async () => {
    open([{ op: 'addShape', id: 'note', label: 'A note' }])
    await saveDefinition()
    expect(downloads).toHaveLength(0)
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'This drawing holds no slot. The shapes of "Abstract bindings" are slots.', tone: 'info' })])
  })

  it('writes no file where the map does not come, says so, and asks again at the next save', async () => {
    mapComes.now = false
    await saveDefinition()
    expect(downloads).toHaveLength(0)
    expect(toasts.all).toEqual([expect.objectContaining({ message: MAP_DID_NOT_COME, tone: 'error' })])
    mapComes.now = true
    await saveDefinition()
    expect(downloads.map((download) => download.name)).toEqual([FILE])
  })

  it('saves a drawing with a fact that is no text without that fact, and names the fact in the message', async () => {
    const doc = applyOps(createDocument('Untitled diagram'), FIRST_DRAWING).doc
    const intake = { ...doc.nodes.intake, factory: { facts: { ...doc.nodes.intake.factory?.facts, about: 5 as unknown as string } } }
    useDoc.getState().setDocument({ ...doc, nodes: { ...doc.nodes, intake } })
    await saveDefinition()
    expect(await downloads[0].text()).toBe(KEPT)
    expect(toasts.all).toEqual([expect.objectContaining({ message: `Downloaded “${FILE}”: ${HOLDS}. 1 thing is not in the file: "Intake": "about" is no text. A fact takes one line of text.`, tone: 'success' })])
  })

  it('writes no file for a drawing that cannot be read, asks for no place, and says so in one sentence', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { save } = installPickers({ save: diskFile('ours.yaml').handle })
    const doc = applyOps(createDocument('Untitled diagram'), FIRST_DRAWING).doc
    useDoc.getState().setDocument({ ...doc, layers: 5 as unknown as typeof doc.layers })
    await saveDefinition()
    expect(save).not.toHaveBeenCalled()
    expect(downloads).toHaveLength(0)
    expect(toasts.all).toEqual([expect.objectContaining({ message: NOT_READ, tone: 'error' })])
    expect(NOT_READ).toBe('The definition was not saved: something in this drawing could not be read.')
  })

  it('changes nothing of the drawing: no fact, no step of Undo, no mark of an unsaved change', async () => {
    useDoc.getState().updateNode('intake', { label: 'Front door' })
    const before = useDoc.getState()
    await saveDefinition()
    const after = useDoc.getState()
    expect(after.doc).toBe(before.doc)
    expect(after.dirty).toBe(before.dirty)
    expect(after.revision).toBe(before.revision)
    after.undo()
    expect(useDoc.getState().doc.nodes.intake.label).toBe('Intake')
  })

  it('writes the main diagram while the diagram inside a shape is open', async () => {
    const made = applyOps(useDoc.getState().doc, [{ op: 'createSubDiagram', shape: 'rentals' }])
    useDoc.getState().setDocument(made.doc)
    expect(useDoc.getState().enterDiagram('rentals')).toBe(true)
    await saveDefinition()
    expect(await downloads[0].text()).toBe(KEPT)
  })
})

describe('the name of the file', () => {
  it('is the id of the factory and the ending of a definition file', () => {
    expect(definitionFileName('city-bikes')).toBe('city-bikes.definition.yaml')
  })

  it('is made safe by the rule for every file the app saves where a system keeps the id for a device', () => {
    expect(definitionFileName('con')).toBe('con diagram.definition.yaml')
  })

  it('is the name that the rule of every export gives the id with the ending of a definition file', () => {
    for (const id of ['kite-workshop', 'loft-2', 'k9', 'factory', 'con', 'k'.repeat(80)]) expect(definitionFileName(id), id).toBe(exportFileName(id, DEFINITION_FILE_END.slice(1)))
  })
})

describe('the command', () => {
  it('stands under File with its title and its hint, and has no chord', () => {
    expect(definitionCommands()).toEqual([expect.objectContaining({ id: 'definition.save', title: SAVE_TITLE, group: 'File', meta: { hint: SAVE_HINT } })])
    expect(Object.keys(definitionCommands()[0]).sort()).toEqual(['group', 'id', 'keywords', 'meta', 'run', 'title'])
  })

  it('saves the file when it is run', async () => {
    const toasts = recordToasts()
    const downloads = catchDownloads()
    open(FIRST_DRAWING)
    definitionCommands()[0].run()
    await vi.waitFor(() => expect(downloads.map((download) => download.name)).toEqual([FILE]))
    toasts.stop()
    vi.restoreAllMocks()
  })
})
