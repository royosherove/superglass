import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { drawing, wire } from '../../model/testing/drawing'
import { loadedWith } from '../../testing/imports'
import { connectorName, headOf } from './called'
import * as facts from './facts'

describe('how a shape is headed and what a connector is called', () => {
  it('is handed on by the facts of the card: each is written once', () => {
    expect(facts.headOf).toBe(headOf)
    expect(facts.connectorName).toBe(connectorName)
  })

  it('loads no store, no component and no package, so a file that reads a drawing and nothing else may ask it', () => {
    const loaded = loadedWith('src/ui/whatIs/called.ts')
    expect([...loaded.packages.keys()]).toEqual([])
    expect(loaded.files.filter((file) => /\.tsx$|^src\/(store|remote|scene)\//.test(file))).toEqual([])
  })

  it('heads a plain box by its name alone, and a box with no name by the name of its kind', () => {
    const box = (label: string) => createNode({ id: 'b', layerId: 'l', kind: 'box', label })
    expect(headOf(box('Ledger'))).toEqual({ name: 'Ledger', kind: '', sentence: '' })
    expect(headOf(box(''))).toEqual({ name: 'Box', kind: '', sentence: '' })
  })

  it('calls a connector by the first line of its text, else by the two shapes it joins', () => {
    const named = wire('w', 'till', 'ledger', '\nposts\nnightly')
    const bare = wire('v', 'till', 'ledger')
    const doc = drawing(['till', 'ledger'], [named, bare])
    expect(connectorName(doc, named)).toBe('posts')
    expect(connectorName(doc, bare)).toBe('till to ledger')
  })
})
