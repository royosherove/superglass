// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Lists } from '../../drop/tell'
import { barGoes, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { createDocument } from '../../model/defaults'
import { NAME } from '../../name.mjs'
import { IMPORT_LIMITS } from '../limits'
import { dot } from './format'
import { digraph, edge, node } from './testing/file'

/** A DOT file at the two doors of the page, with a list that holds DOT alone: the drop on the drawing, and File, Open diagram. */

const LISTS: Lists = { formats: [dot], neverRead: [] }
const MOST = IMPORT_LIMITS.laidOfEach
const file = (name: string, text: string): File => new File([text], name, { type: '' })
const small = (): File => file('plan.gv', digraph(node('a', { label: 'Intake' }), edge(['a', 'b'])))
/** Every node says where it stands, and no cluster holds one. */
const placed = (): File => file('ring.gv', digraph(node('a', { label: 'Intake', pos: '0,0' }), node('b', { pos: '200,-80' }), edge(['a', 'b'])))
const tooMany = (): File => file('big.gv', digraph(...Array.from({ length: MOST + 1 }, (_, at) => node(`n${at}`))))

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)
const labels = () => Object.values(useDoc.getState().doc.nodes).map((one) => one.label)

let open: string

beforeEach(() => {
  barGoes()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  const doc = createDocument('Test')
  open = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a DOT file at the doors of the page', () => {
  it('opens as a new diagram where it is let go on the drawing, and says that it was laid out', async () => {
    await takeChosenFiles([small()], LISTS)
    expect(useDoc.getState().doc.id).not.toBe(open)
    expect(labels()).toEqual(['Intake', 'b'])
    expect(said()).toEqual(['Opened “plan.gv” as a new diagram, laid out by Superglass in its own colours. The DOT file stays as it is.'])
  })

  it('is kept as a file where it holds more nodes than are opened, with the sentence that counts them', async () => {
    await takeChosenFiles([tooMany()], LISTS)
    expect(useDoc.getState().doc.id).toBe(open)
    expect(kept()).toEqual(['big.gv'])
    expect(said()).toEqual([
      '“big.gv” was added as the file “Big”, kept inside this drawing. It holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so it was kept as a file.',
    ])
  })

  it('opens from File, Open diagram', async () => {
    expect(await showPicked({ file: small(), handle: null }, LISTS)).toBe(true)
    expect(labels()).toEqual(['Intake', 'b'])
    expect(said()).toEqual(['Opened “plan.gv” as a new diagram, laid out by Superglass in its own colours. The DOT file stays as it is.'])
  })

  it.each([
    ['let go on the drawing', async () => void (await takeChosenFiles([placed()], LISTS))],
    ['opened from File, Open diagram', async () => void (await showPicked({ file: placed(), handle: null }, LISTS))],
  ])('says of a file that says its places, %s, that it was opened and not that it was laid out', async (_door, through) => {
    await through()
    expect(labels()).toEqual(['Intake', 'b'])
    expect(said()).toEqual([`Opened “ring.gv” as a new diagram, in ${NAME.possessive} own colours. The DOT file stays as it is.`])
  })

  it('opens nothing from File, Open diagram where it holds more nodes than are opened, and keeps nothing', async () => {
    expect(await showPicked({ file: tooMany(), handle: null }, LISTS)).toBe(false)
    expect(useDoc.getState().doc.id).toBe(open)
    expect(kept()).toEqual([])
    expect(said()).toEqual(['“big.gv” holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so nothing was opened.'])
  })
})
