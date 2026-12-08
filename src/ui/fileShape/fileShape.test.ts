import { describe, expect, it } from 'vitest'
import type { DocFile } from '../../files/table'
import { createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { STRANGERS_NAME_ALONE, strangersName } from '../../testing/strangersName'
import { factsSaid, isFileShape } from './fileShape'

const HASH = 'ab'.repeat(32)
const paper: DocFile = { name: 'spec.pdf', type: 'application/pdf', bytes: 48_000, hash: HASH }
const photo: DocFile = { name: 'team.png', type: 'image/png', bytes: 9_000, hash: HASH }
const holding = (file: string): NodeItem => ({ ...createNode({ layerId: 'l', kind: 'image' }), file })

describe('a file shape', () => {
  it('is an image shape whose file is no picture', () => {
    expect(isFileShape({ files: { f1: paper } }, holding('f1'))).toBe(true)
  })

  it('is said in the panel by its file’s name on one line, with what the file is where it is no picture, and its size', () => {
    expect(factsSaid(paper)).toBe('“spec.pdf” (PDF), 47 kB')
    expect(factsSaid(photo)).toBe('“team.png”, 9 kB')
    expect(factsSaid({ ...photo, name: 'team\u202egnp.exe' })).toBe('“teamgnp.exe”, 9 kB')
  })

  it('says the file’s name between marks that the name cannot close: a name that says a kind and a size of its own does not read as the panel’s', () => {
    expect(factsSaid({ ...paper, name: 'spec.pdf (PDF), 48 kB ”and more“.exe' })).toBe('“spec.pdf (PDF), 48 kB ’and more‘.exe” (PDF), 47 kB')
    expect(factsSaid({ ...paper, name: strangersName('.pdf') })).toBe(`${STRANGERS_NAME_ALONE} (PDF), 47 kB`)
    expect(factsSaid({ ...photo, name: '\u202e' })).toBe('file, 9 kB')
  })

  it('is no stored picture, and no shape whose file the drawing does not have', () => {
    expect(isFileShape({ files: { f1: photo } }, holding('f1'))).toBe(false)
    expect(isFileShape({ files: {} }, holding('f1'))).toBe(false)
    expect(isFileShape({ files: { f1: paper } }, createNode({ layerId: 'l', kind: 'image' }))).toBe(false)
  })
})
