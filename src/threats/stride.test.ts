import { describe, expect, it } from 'vitest'
import { conceptById, SHIPPED_PACKS } from '../model/defaults'
import { INCIDENT, kindsOfLabel, kindsSaid, STRIDE, STRIDE_MARK } from './stride'
import { made, storeys } from './testing'
import type { Made } from './testing'
import { threatModelTold } from './told'

const lettersOf = (kinds: readonly { letter: string }[]): string => kinds.map((kind) => kind.letter).join('')

/** A shape of a kind with its words, which a row says after the making; in a group where one is said. */
function laid(d: Made, id: string, layer: string, concept: string | undefined, label: string, group?: string): void {
  const shape = d.doc.nodes[d.shape(id, layer, 0, 0)]
  shape.concept = concept
  shape.label = label
  if (group !== undefined) shape.groupId = group
}

/** A small bakery of our own: a till and an oven on the floor, a ledger in the office above. */
function bakery(): Made {
  const d = made(['floor', 'office'])
  d.shape('till', 'floor', 0, 0)
  d.shape('oven', 'floor', 300, 0)
  d.shape('ledger', 'office', 0, 0)
  return d
}

/** What is said of a drawing, one line a shape. */
const saidOf = (d: Made): string[] => kindsSaid(d.doc).map(({ shape, kinds, response }) => `${shape}: ${lettersOf(kinds)}${response ? ', has a response' : ''}`)

describe('the six kinds of STRIDE', () => {
  it('are six rows in the order of the word, each a letter, a name and one everyday sentence', () => {
    expect(STRIDE).toEqual([
      { letter: 'S', name: 'Spoofing', means: 'someone pretends to be someone or something else.' },
      { letter: 'T', name: 'Tampering', means: 'something is changed that should not be.' },
      { letter: 'R', name: 'Repudiation', means: 'nobody can prove who did it.' },
      { letter: 'I', name: 'Information disclosure', means: 'someone reads what they should not.' },
      { letter: 'D', name: 'Denial of service', means: 'the service is kept from the people it is for.' },
      { letter: 'E', name: 'Elevation of privilege', means: 'someone gets rights they were never given.' },
    ])
    expect(lettersOf(STRIDE)).toBe('STRIDE')
  })

  it('say no letter and no name twice, and each name begins with its letter', () => {
    expect(new Set(STRIDE.map((kind) => kind.letter)).size).toBe(6)
    expect(new Set(STRIDE.map((kind) => kind.name.toLowerCase())).size).toBe(6)
    for (const { letter, name } of STRIDE) expect(name.startsWith(letter), name).toBe(true)
  })

  it('are the six that the hint of the STRIDE mark names, in the same order and nothing else', () => {
    expect(conceptById(STRIDE_MARK)).toMatchObject({ name: 'STRIDE mark', hint: STRIDE.map((kind) => kind.name).join(', ') })
  })

  it('name the shape that says what went wrong by one id, the id of the Incident of the pack Incident response', () => {
    expect(INCIDENT).toBe('incident-case')
    expect(SHIPPED_PACKS.find((pack) => pack.id === 'incident')?.shapes.find((shape) => shape.id === INCIDENT)?.name).toBe('Incident')
  })
})

describe('the label of a STRIDE mark', () => {
  it.each([
    ['S', 'S'],
    ['S E', 'SE'],
    ['S T R I D E', 'STRIDE'],
    ['s, e', 'SE'],
    ['E S', 'SE'],
    ['S S', 'S'],
    ['S, s, Spoofing', 'S'],
    ['Denial of service', 'D'],
    ['denial of service, E', 'DE'],
    ['  Information   disclosure  ', 'I'],
    ['Tampering, Repudiation', 'TR'],
  ])('“%s” says the kinds %s: a name of the six or single letters of the six with blanks between, in each part between commas, capitals or not, each kind once in the order of the word', (label, kinds) => {
    expect(lettersOf(kindsOfLabel(label))).toBe(kinds)
  })

  it.each([['STRIDE'], ['SE'], ['A01'], ['?'], [''], ['S,'], ['S, A01'], ['Spoofing Tampering'], ['S Tampering'], ['Denial'], ['S.'], ['S/E']])('“%s” says no kind: every part must be a name or single letters of the six', (label) => {
    expect(kindsOfLabel(label)).toEqual([])
  })

  it('a new mark says a question mark, which is no kind', () => {
    expect(kindsOfLabel(conceptById(STRIDE_MARK)!.label)).toEqual([])
  })
})

describe('the kinds said of the shapes of a diagram', () => {
  it('a mark in a group with a shape says its kinds of that shape, and of no shape outside the group', () => {
    const d = bakery()
    d.doc.nodes.till.groupId = 'g'
    laid(d, 'm', 'floor', STRIDE_MARK, 'S E', 'g')
    expect(saidOf(d)).toEqual(['till: SE'])
  })

  it('says them of every shape of the group that is no STRIDE mark, a zone and another mark among them, in the order of the diagram', () => {
    const d = bakery()
    d.zone('shop', 'floor', [0, 0, 900, 900], null)
    for (const id of ['oven', 'till', 'shop']) d.doc.nodes[id].groupId = 'g'
    laid(d, 'a', 'floor', 'threat-asset', 'A01', 'g')
    laid(d, 'm', 'floor', STRIDE_MARK, 'Tampering', 'g')
    expect(saidOf(d)).toEqual(['till: T', 'oven: T', 'shop: T', 'a: T'])
  })

  it('several marks in one group say their kinds together, each once in the order of the word; a mark that says no kind adds none', () => {
    const d = bakery()
    d.doc.nodes.till.groupId = 'g'
    laid(d, 'm1', 'floor', STRIDE_MARK, 'E, D', 'g')
    laid(d, 'm2', 'floor', STRIDE_MARK, 'd s', 'g')
    laid(d, 'm3', 'floor', STRIDE_MARK, '?', 'g')
    expect(saidOf(d)).toEqual(['till: SDE'])
  })

  it('with an Incident in the group the kinds are the Incident’s and have a response; the other shapes of the group are not spoken of', () => {
    const d = bakery()
    d.doc.nodes.till.groupId = 'g'
    laid(d, 'theft', 'floor', INCIDENT, 'Till emptied', 'g')
    laid(d, 'm', 'floor', STRIDE_MARK, 'S', 'g')
    d.doc.nodes.ledger.groupId = 'h'
    laid(d, 'n', 'office', STRIDE_MARK, 'R', 'h')
    expect(saidOf(d)).toEqual(['ledger: R', 'theft: S, has a response'])
  })

  it('a mark in no group says nothing: alone, with a word that no other shape of its layer wears, or with marks alone', () => {
    const d = bakery()
    laid(d, 'm', 'floor', STRIDE_MARK, 'S')
    laid(d, 'n', 'floor', STRIDE_MARK, 'T', 'g')
    d.doc.nodes.ledger.groupId = 'g'
    laid(d, 'o', 'office', STRIDE_MARK, 'I', 'pair')
    laid(d, 'p', 'office', STRIDE_MARK, 'D', 'pair')
    expect(saidOf(d)).toEqual([])
  })

  it('a mark that says no kind says nothing of its group, and a drawing with no mark has no line', () => {
    const d = bakery()
    d.doc.nodes.till.groupId = 'g'
    laid(d, 'm', 'floor', STRIDE_MARK, 'STRIDE', 'g')
    expect(saidOf(d)).toEqual([])
    expect(saidOf(bakery())).toEqual([])
  })
})

describe('the reader of threats, which says no kind yet', () => {
  /** Three storeys with one more shape in the group of "api": the mark, or a plain shape with the same words. */
  const told = (concept: string | undefined): string => {
    const d = storeys()
    d.doc.nodes.api.groupId = 'g'
    laid(d, 'm', 'services', concept, 'S E', 'g')
    return threatModelTold(d.doc).text
  }

  it('answers a drawing with a STRIDE mark in a group as it answers the same drawing with a plain shape there', () => {
    expect(told(STRIDE_MARK)).toBe(told(undefined))
    expect(told(STRIDE_MARK)).toContain('"api"')
    for (const { name } of STRIDE) expect(told(STRIDE_MARK), name).not.toContain(name)
  })
})
