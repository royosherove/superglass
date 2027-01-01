import { describe, expect, it } from 'vitest'
import { readingsOf } from './asOneWord'
import { findElsewhere, findItems, nameRung } from './find'
import { drawingOf, explain, indexOf, SAID, withInside } from './testkit'
import { indexItems } from './items'

/** A hyphen in what is typed: read as it is written, and as a break between words ("flour-mill" for "Flour mill"). */

const ALL = { limit: 100, away: () => false }

const SHAPES = indexOf([
  { id: 'mill', concept: 'function', label: 'Flour mill' },
  { id: 'close', concept: 'durable-workflow', label: 'Month-end close' },
  { id: 'rye', concept: 'queue', label: 'Rye bread oven' },
  { id: 'paths', concept: 'storage', label: 'recipes/rye.loaf' },
])
const found = (typed: string) => findItems(SHAPES, typed, ALL).rows.map(({ item, rung }) => [item.id, rung])

describe('how what was typed is read', () => {
  const apart = (typed: string) => readingsOf(typed)[1]

  it('as it is written, then with each hyphen between letters or digits as a break', () => {
    expect(readingsOf('Flour-mill')).toEqual(['Flour-mill', 'Flour mill'])
    expect(['rye-bread-oven', 'mill--2', 'crème-brûlée', 'the-bakers’-oven'].map(apart)).toEqual(['rye bread oven', 'mill 2', 'crème brûlée', 'the bakers’ oven'])
  })

  it('without a hyphen at its start and at its end', () => {
    for (const typed of ['flour-', '-flour', '--flour--', ' flour- ']) expect(readingsOf(typed), typed).toEqual(['flour'])
    expect(readingsOf('-flour-mill-')).toEqual(['flour-mill', 'flour mill'])
  })

  it('as it was typed and no other way where it holds no such hyphen', () => {
    for (const typed of ['', ' ', '-', '---', 'flour mill ', 'recipes/rye.loaf', 'bread -> oven', 'bread - oven', '-> oven', '- oven']) expect(readingsOf(typed), typed).toEqual([typed])
  })
})

describe('a name typed with hyphens', () => {
  it('finds what it finds with blanks, as well', () => {
    for (const typed of ['flour mill', 'rye bread oven', 'mill flour', 'flour mi', 'bread oven', 'mill function']) {
      expect(found(typed), typed).not.toEqual([])
      expect(found(typed.replaceAll(' ', '-')), typed).toEqual(found(typed))
    }
  })

  it('marks the letters of each word', () => {
    const runs = (typed: string) => findItems(SHAPES, typed, ALL).rows[0].runs
    expect(runs('flour-mill')).toEqual([[0, 10]])
    expect(runs('mill-flour')).toEqual([[0, 5], [6, 10]])
  })

  it('has to hold every part', () => {
    expect(found('flour-oven')).toEqual([])
    expect(found('flour-mill-oven')).toEqual([])
  })

  it('finds a name written with a hyphen as ever, typed with it and without it', () => {
    expect(found('month-end close')).toEqual([['close', 1]])
    expect(found('month-end')).toEqual([['close', 2]])
    expect(found('month end')).toEqual([['close', 3]])
    expect(found('month-end-close')).toEqual([['close', 3]])
  })

  it('is what it is without a hyphen at its start or its end', () => {
    for (const typed of ['flour-', '-flour', 'flour-mill-']) expect(found(typed), typed).toEqual(found(typed.replace(/^-|-$/g, '').replace('-', ' ')))
  })

  it('parts no word at a slash or a dot', () => {
    expect(found('recipes/rye.loaf')).toEqual([['paths', 1]])
    expect(found('flour/mill')).toEqual([])
    expect(found('flour.mill')).toEqual([])
  })

  it('leads with the name written so, then the one written with a blank, before an explanation that holds the word', () => {
    const doc = drawingOf([
      { id: 'about', concept: 'function', label: 'Bakery', x: 0 },
      { id: 'blank', concept: 'function', label: 'Rye oven', x: 400 },
      { id: 'hyphen', concept: 'function', label: 'Rye-oven', x: 800 },
    ])
    explain(doc, 'about', 'Has a rye-oven of its own.')
    expect(findItems(indexItems(doc, SAID), 'rye-oven', ALL).rows.map((row) => row.item.id)).toEqual(['hyphen', 'blank', 'about'])
  })

  it('is found in the diagrams inside shapes too', () => {
    const doc = withInside(drawingOf([{ id: 'bakery', label: 'Bakery' }]), 'bakery', 'Bakery', [{ id: 'inner', label: 'Flour mill' }])
    expect(findElsewhere(indexItems(doc, SAID), 'flour-mill', 10).rows.map((row) => row.item.id)).toEqual(['inner'])
  })

  it('stands on the rung of a title that it stands on with blanks', () => {
    expect(nameRung('zoom to fit', 'zoom-to-fit')).toBe(1)
    expect(nameRung('zoom to fit', 'zoom-to')).toBe(2)
    expect(nameRung('zoom to fit', 'fit-zoom')).toBe(3)
    expect(nameRung('zoom to fit', 'zoom-out')).toBeNull()
    expect(nameRung('what-if', 'what-if')).toBe(1)
  })
})
