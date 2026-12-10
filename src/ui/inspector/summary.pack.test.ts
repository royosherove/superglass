import { afterEach, describe, expect, it } from 'vitest'
import { conceptById, CONCEPTS, createDocument, createEdge, createNode, layCopiedConcepts } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { copiedShapeId } from '../../packs/id'
import { keepListedPacks } from '../myShapes/packsListed'
import { selectionPack } from './summary'

/*
 * The side panel's line of the pack the one selected shape comes from: a pack a person copied into the workspace,
 * read there or away, or read there without that shape. Nothing for a shape of a pack that comes with the app,
 * and for a shape of no pack.
 */

const layer = createDocument().layers[0].id
const box = createNode({ id: 'box', layerId: layer, kind: 'box', label: 'A box' })
const ofConcept = (concept: string): NodeItem => ({ ...box, id: concept, concept })
const ROUTER = copiedShapeId('hello', 'router')!

afterEach(() => {
  layCopiedConcepts([])
  keepListedPacks(new Map())
})

describe('selectionPack', () => {
  it('names a copied pack by its folder’s name, in marks, while the workspace reads it', () => {
    layCopiedConcepts([{ ...conceptById('ephemeral-agent')!, id: ROUTER, name: 'Router · Hello pack' }])
    expect(selectionPack([ofConcept(ROUTER)], [])).toBe('From the pack "hello", copied into this workspace.')
  })

  it('says of a copied pack that is away that this workspace does not read it', () => {
    expect(selectionPack([ofConcept(ROUTER)], [])).toBe('From the copied pack "hello", which is not read in this workspace.')
  })

  it('says of a copied pack that the workspace reads, and that has no such shape, which shape it has no more', () => {
    keepListedPacks(new Map([['hello', 'read']]))
    expect(selectionPack([ofConcept(ROUTER)], [])).toBe('From the copied pack "hello", which has no shape "router" now.')
  })

  it.each(['unreadable', 'unanswered'] as const)('says of a copied pack that is listed and not read (%s) what it says of one that is away', (stands) => {
    keepListedPacks(new Map([['hello', stands]]))
    expect(selectionPack([ofConcept(ROUTER)], [])).toBe('From the copied pack "hello", which is not read in this workspace.')
  })

  it('names a folder of the longest name a pack may have whole', () => {
    const folder = 'a'.repeat(30)
    expect(selectionPack([ofConcept(copiedShapeId(folder, 'router')!)], [])).toBe(`From the copied pack "${folder}", which is not read in this workspace.`)
  })

  it.each([
    ['a mark of direction in the folder’s name', 'x-he\u202ello.router'],
    ['a folder’s name of 31 letters', `x-${'a'.repeat(31)}.router`],
    ['markup in the folder’s name', 'x-<b>.router'],
    ['a capital letter in the folder’s name', 'x-Hello.router'],
    ['two dots', 'x-hello.router.more'],
  ])('says nothing of an id that is no copied pack’s: %s', (_what, concept) => {
    expect(selectionPack([ofConcept(concept)], [])).toBe('')
  })

  it('says nothing of any shape of the catalogue: a pack that comes with the app is not named', () => {
    expect(CONCEPTS.length).toBeGreaterThan(100)
    expect(CONCEPTS.filter((concept) => selectionPack([ofConcept(concept.id)], []) !== '').map((concept) => concept.id)).toEqual([])
  })

  it('says nothing of a shape of no pack: an outline, a service of AWS, a shape an extension brought', () => {
    expect(selectionPack([box], [])).toBe('')
    expect(conceptById('aws-simple-storage-service')).toBeDefined()
    expect(selectionPack([ofConcept('aws-simple-storage-service')], [])).toBe('')
    expect(selectionPack([ofConcept('x-thing')], [])).toBe('')
  })

  it('says nothing of several shapes, of a connector, of a shape with a connector and of no selection', () => {
    const router = ofConcept(ROUTER)
    const other = ofConcept(copiedShapeId('hello', 'switch')!)
    const edge = createEdge({ id: 'e', source: router.id, target: other.id })
    expect(selectionPack([router, other], [])).toBe('')
    expect(selectionPack([], [edge])).toBe('')
    expect(selectionPack([router], [edge])).toBe('')
    expect(selectionPack([], [])).toBe('')
  })
})
