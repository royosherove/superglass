import { describe, expect, it } from 'vitest'
import type { CopiesLaid } from '../model/copy'
import { copiesLaidSaid } from './copiesLaidSaid'

/*
 * What the answer of copyShapes says of the laying of the copies, held on records written by hand: no drawing
 * is made and no operation runs. The two lists of new ids are handed as the texts that the operation made of
 * them, and each is said as it was handed.
 */

const IDS_ALONE: CopiesLaid = { nodeIds: ['n-oak', 'n-elm'], edgeIds: ['e-oak-elm'], sankeyIds: [] }
const WHERE = 'the diagram inside Orchard'
const NO_LISTS = { sankeyIds: '', homeLoopIds: '' }

const said = (laid: Partial<CopiesLaid>, lists: Partial<typeof NO_LISTS> = {}): string[] => copiesLaidSaid({ ...IDS_ALONE, ...laid }, WHERE, { ...NO_LISTS, ...lists })

describe('what the laying of copies says', () => {
  it('says nothing where the laying made nothing but shapes and connectors', () => {
    expect(said({})).toEqual([])
  })

  it('says one Sankey of its own by the text handed for it', () => {
    expect(said({ sankeyIds: ['s-plum'] }, { sankeyIds: 's-plum' })).toEqual(['The copied bands are a Sankey of their own, s-plum.'])
  })

  it('says several Sankeys of their own by the text handed for them', () => {
    expect(said({ sankeyIds: ['s-plum', 's-pear', 's-fig'] }, { sankeyIds: 's-plum, s-pear and 1 more' })).toEqual(['The copied bands are Sankeys of their own, s-plum, s-pear and 1 more.'])
  })

  it('says a full diagram by its place, with a capital, where no copied Sankey found room', () => {
    expect(said({ full: 'diagram', sankeysLeft: 2 })).toEqual(['The diagram inside Orchard holds 200 Sankeys, which is the most: the copied bands are plain connectors.'])
  })

  it('says a full diagram with how many of the copied Sankeys found room', () => {
    expect(said({ sankeyIds: ['s-plum', 's-pear'], full: 'diagram', sankeysLeft: 1 }, { sankeyIds: 's-plum, s-pear' })).toEqual([
      'The copied bands are Sankeys of their own, s-plum, s-pear.',
      'The diagram inside Orchard holds 200 Sankeys, which is the most: 2 of the 3 copied Sankeys found room, and the bands of the other are plain connectors.',
    ])
  })

  it('says a full document where no copied Sankey found room', () => {
    expect(said({ full: 'document', sankeysLeft: 1 })).toEqual(['The document holds 2,000 Sankeys, which is the most: the copied bands are plain connectors.'])
  })

  it('says a full document with how many of the copied Sankeys found room', () => {
    expect(said({ sankeyIds: ['s-plum'], full: 'document', sankeysLeft: 2 }, { sankeyIds: 's-plum' })).toEqual([
      'The copied bands are a Sankey of their own, s-plum.',
      'The document holds 2,000 Sankeys, which is the most: 1 of the 3 copied Sankeys found room, and the bands of the others are plain connectors.',
    ])
  })

  it('says one picture of a copied note that found no room', () => {
    expect(said({ picturesPast: 1 })).toEqual(['1 picture of the copied notes was left out: a drawing holds 20,000,000 characters of pictures at the most. Each is a picture that is gone in its copy.'])
  })

  it('says several pictures of copied notes that found no room', () => {
    expect(said({ picturesPast: 3 })).toEqual(['3 pictures of the copied notes were left out: a drawing holds 20,000,000 characters of pictures at the most. Each is a picture that is gone in its copy.'])
  })

  it('says one loop that came with the copies by the text handed for it', () => {
    expect(said({ homeLoopIds: ['h-vine'] }, { homeLoopIds: 'h-vine' })).toEqual(['1 loop came with them: the new loop is h-vine.'])
  })

  it('says several loops that came with the copies by the text handed for them', () => {
    expect(said({ homeLoopIds: ['h-vine', 'h-ivy'] }, { homeLoopIds: 'h-vine, h-ivy' })).toEqual(['2 loops came with them: the new loops are h-vine, h-ivy.'])
  })

  it('says one loop that found no room', () => {
    expect(said({ homeLoopsPast: 1 })).toEqual(['1 loop was not copied: a diagram keeps 2,000 loops at the most, and a document 20,000.'])
  })

  it('says several loops that found no room', () => {
    expect(said({ homeLoopsPast: 4 })).toEqual(['4 loops were not copied: a diagram keeps 2,000 loops at the most, and a document 20,000.'])
  })

  it('says all of it in one order: the Sankeys, what is full, the pictures, the loops that came, the loops that did not', () => {
    const all = said({ sankeyIds: ['s-plum', 's-pear'], full: 'document', sankeysLeft: 1, picturesPast: 2, homeLoopIds: ['h-vine'], homeLoopsPast: 3 }, { sankeyIds: 's-plum, s-pear', homeLoopIds: 'h-vine' })
    expect(all).toEqual([
      'The copied bands are Sankeys of their own, s-plum, s-pear.',
      'The document holds 2,000 Sankeys, which is the most: 2 of the 3 copied Sankeys found room, and the bands of the other are plain connectors.',
      '2 pictures of the copied notes were left out: a drawing holds 20,000,000 characters of pictures at the most. Each is a picture that is gone in its copy.',
      '1 loop came with them: the new loop is h-vine.',
      '3 loops were not copied: a diagram keeps 2,000 loops at the most, and a document 20,000.',
    ])
  })
})
