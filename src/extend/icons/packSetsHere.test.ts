import { afterEach, describe, expect, it } from 'vitest'
import { isShapeTheme, lookArtwork, registerShapeTheme, shapeThemes } from '../../art/registry'
import type { Extension } from '../format'
import { setKnown } from '../known'
import type { PackSetFiles } from '../packs/manifest'
import { packSetId } from '../packs/packIconSet'
import grammarSet from './examples/blueprint-grammar.superglass-ext.json'
import { lookAtPackSets, takePackSetsHere } from './packSetsHere'
import type { PackSetHanded } from './packSetsHere'

/**
 * The icon sets of packs in a process with no page: held by the id that `packSetId` makes for as long as a look
 * hands them, given back when it no longer does, and never laid over a set that stands.
 */

const files = (paper: string): PackSetFiles => ({ grammar: JSON.stringify({ paper, ink: '#1b2a4a' }), pictures: [] })
const handed = (folder: string, of: PackSetFiles = files('#fdf6e3')): PackSetHanded => ({ folder, name: `Pack ${folder}`, about: 'Made up for a row.', files: of })
const PIER = packSetId('pier') as string

/** What the next look hands: a list once, then nothing until it is laid again, as a look that was made in this turn. */
let stands: readonly PackSetHanded[] | null = null
function look(...sets: PackSetHanded[]): void {
  stands = sets
  lookAtPackSets()
}

takePackSetsHere(() => {
  const now = stands
  stands = null
  return now
})

afterEach(() => {
  setKnown([])
  look()
})

describe('the icon sets of packs in a process with no page', () => {
  it('holds a handed set as a shape theme under the id made of the pack\'s folder, with the pack\'s name and sentence', () => {
    expect(isShapeTheme(PIER)).toBe(false)
    look(handed('pier'))
    expect(shapeThemes().find((theme) => theme.id === PIER)).toEqual({ id: PIER, name: 'Pack pier', description: 'Made up for a row.' })
    expect(lookArtwork(`${PIER}/queue`)).not.toBeNull()
  })

  it('changes nothing where a look hands nothing: the folder was looked at already in this turn', () => {
    look(handed('pier'))
    lookAtPackSets()
    lookAtPackSets()
    expect(isShapeTheme(PIER)).toBe(true)
  })

  it('gives a set back when a look no longer hands it, and the set rests: a drawing that names it keeps its look', () => {
    look(handed('pier'), handed('quay'))
    look(handed('quay'))
    expect(isShapeTheme(PIER)).toBe(false)
    expect(isShapeTheme(packSetId('quay'))).toBe(true)
    expect(lookArtwork(`${PIER}/queue`)).not.toBeNull()
  })

  it('takes a set anew when its files are others, and leaves it where they are the same object', () => {
    const first = files('#fdf6e3')
    look(handed('pier', first))
    const before = shapeThemes()
    look(handed('pier', first))
    expect(shapeThemes()).toBe(before)
    expect(JSON.stringify(lookArtwork(`${PIER}/queue`))).toContain('#fdf6e3')
    look(handed('pier', files('#e0f2e9')))
    expect(isShapeTheme(PIER)).toBe(true)
    expect(JSON.stringify(lookArtwork(`${PIER}/queue`))).toContain('#e0f2e9')
  })

  it('passes over a folder whose name cannot stand in an id, and a set that the check of a set does not take', () => {
    look(handed('No Such Name!'), handed('pier', { grammar: '{ "paper": 7 }', pictures: [] }))
    expect(shapeThemes().filter((theme) => theme.name.startsWith('Pack '))).toEqual([])
  })

  it('never lays a set over one that stands under its id, and takes it once that one went', () => {
    const takeBack = registerShapeTheme({ id: PIER, name: 'Came another way', description: '' }, {})
    const pier = handed('pier')
    look(pier)
    expect(shapeThemes().find((theme) => theme.id === PIER)?.name).toBe('Came another way')
    takeBack()
    look(pier)
    expect(shapeThemes().find((theme) => theme.id === PIER)?.name).toBe('Pack pier')
  })

  it('gives a set back the moment the list of extensions holds an icon set under its id, whatever its state', () => {
    look(handed('pier'), handed('quay'))
    const offered = { ...grammarSet, id: PIER, by: 'agent', made: '', changed: '', accepted: false, on: true } as unknown as Extension
    setKnown([{ id: PIER, extension: offered }, { id: packSetId('quay') as string, extension: { ...offered, id: packSetId('quay') as string, kind: 'view' } }])
    expect(isShapeTheme(PIER)).toBe(false)
    // An extension of another kind under the id of a set is no icon set: that set stays.
    expect(isShapeTheme(packSetId('quay'))).toBe(true)
  })
})
