// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { readReference } from '../../patterns/reference'
import type { Refused } from '../../patterns/types'
import { chipsOf, listReferences, readKeptReferences, REFERENCES_KEY, underIndustries } from './references'
import { keepReferences, NOT_OFFERED, OF_ANSWERS, ofDrawing } from './testkit'
import { KEEPING_UNREAD, refusedSays } from './words'

afterEach(() => window.localStorage.removeItem(REFERENCES_KEY))

describe('the references the gallery shows', () => {
  it('are none while none ships and this browser keeps none', () => {
    expect(listReferences()).toEqual({ listed: [], refused: [] })
  })

  it('are what this browser keeps, of both kinds, each read by the model’s reader', () => {
    keepReferences([OF_ANSWERS, ofDrawing()])
    const { listed, refused } = listReferences()
    expect(listed.map((one) => [one.from, one.reference.name, 'pattern' in one.reference ? 'answers' : 'drawing'])).toEqual([
      ['browser', OF_ANSWERS.name, 'answers'],
      ['browser', ofDrawing().name, 'drawing'],
    ])
    expect(refused).toEqual([])
  })

  it('leave out one whose answer is not offered, and say its name and the reader’s sentence of it', () => {
    const { listed, refused } = readKeptReferences(JSON.stringify([NOT_OFFERED, OF_ANSWERS]))
    expect(listed.map((one) => one.reference.name)).toEqual([OF_ANSWERS.name])
    expect(refused).toEqual([refusedSays(NOT_OFFERED.name, (readReference(JSON.stringify(NOT_OFFERED)) as Refused).refused)])
    expect(refused[0]).toContain(NOT_OFFERED.name)
    expect(readKeptReferences(JSON.stringify(['no reference'])).refused).toEqual([(readReference('"no reference"') as Refused).refused])
  })

  it('say of a text that is no list that the keeping could not be read', () => {
    expect(readKeptReferences('{"a":1}')).toEqual({ listed: [], refused: [KEEPING_UNREAD] })
    expect(readKeptReferences('{not json')).toEqual({ listed: [], refused: [KEEPING_UNREAD] })
  })
})

describe('the chips and the headings', () => {
  const { listed } = readKeptReferences(JSON.stringify([OF_ANSWERS, ofDrawing(), { ...OF_ANSWERS, name: 'A second of A', size: 'Size L' }]))

  it('name exactly the industries and the sizes of the references, each once, in the order they first stand', () => {
    expect(chipsOf(listed)).toEqual({ industries: ['Industry A', 'Industry B'], sizes: ['Size S', 'Size L'] })
  })

  it('put every reference under its industry while no chip is pressed', () => {
    expect(underIndustries(listed, { industry: null, size: null }).map((one) => [one.industry, one.listed.length])).toEqual([
      ['Industry A', 2],
      ['Industry B', 1],
    ])
  })

  it('narrow by a pressed chip of either row, and by both', () => {
    expect(underIndustries(listed, { industry: 'Industry A', size: null }).map((one) => one.industry)).toEqual(['Industry A'])
    expect(underIndustries(listed, { industry: null, size: 'Size L' }).flatMap((one) => one.listed.map((each) => each.reference.name))).toEqual(['A second of A', 'Our own line'])
    expect(underIndustries(listed, { industry: 'Industry B', size: 'Size S' })).toEqual([])
  })
})
