import { describe, expect, it } from 'vitest'
import { LEFT_OUT_KINDS, leftOutOf, emptyTally } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { openedSays, refusedSays } from './words'

const said = (kind: (typeof LEFT_OUT_KINDS)[number], count: number): string => openedSays('plan.drawio', 1, [{ kind, count }]).replace(/^.*Left out: (.*)\. The draw\.io file stays as it is\.$/, '$1')

describe('the sentences of a draw.io file that is opened', () => {
  it('says what was opened, and that the file stays as it is', () => {
    expect(openedSays('plan.drawio', 1, [])).toBe('Opened “plan.drawio” as a new diagram, in Superglass’s own colours. The draw.io file stays as it is.'.replace('’', "'"))
  })

  it('says what was left out in one list, joined by semicolons', () => {
    const leftOut = [
      { kind: 'looseConnectors', count: 3 },
      { kind: 'pictures', count: 2 },
    ] as const
    expect(openedSays('plan.drawio', 1, leftOut)).toBe(
      "Opened “plan.drawio” as a new diagram, in Superglass's own colours. Left out: 3 connectors that end on no shape; 2 pictures, now plain boxes. The draw.io file stays as it is.",
    )
  })

  it('says which page of how many was opened, before what was left out', () => {
    expect(openedSays('plan.drawio', 3, [])).toBe("Opened page 1 of 3 of “plan.drawio” as a new diagram, in Superglass's own colours. The other 2 pages were not opened. The draw.io file stays as it is.")
    expect(openedSays('plan.drawio', 2, [{ kind: 'merged', count: 1 }])).toBe(
      "Opened page 1 of 2 of “plan.drawio” as a new diagram, in Superglass's own colours. The other page was not opened. Left out: 1 layer or group, merged. The draw.io file stays as it is.",
    )
  })

  it('says each of the eight kinds in its own line, of one thing and of several', () => {
    expect(LEFT_OUT_KINDS.map((kind) => said(kind, 1))).toEqual([
      '1 icon, now a plain box',
      '1 picture, now a plain box',
      '1 other shape, now a plain box',
      'styles of 1 shape or label',
      '1 connector that ends on no shape',
      'links and details of 1 shape',
      '1 layer or group, merged',
      '1 other thing that was not read',
    ])
    expect(LEFT_OUT_KINDS.map((kind, at) => said(kind, [12, 3, 7, 15, 3, 4, 5, 6][at]))).toEqual([
      '12 icons, now plain boxes',
      '3 pictures, now plain boxes',
      '7 other shapes, now plain boxes',
      'styles of 15 shapes and labels',
      '3 connectors that end on no shape',
      'links and details of 4 shapes',
      '5 layers or groups, merged',
      '6 other things that were not read',
    ])
    expect(said('icons', 7412)).toBe('7,412 icons, now plain boxes')
  })

  it('lists the kinds that count something, the larger count first and in the order of the list where two are equal', () => {
    expect(leftOutOf({ ...emptyTally(), notRead: 2, icons: 2, merged: 5, pictures: 0, styles: 2 })).toEqual([
      { kind: 'merged', count: 5 },
      { kind: 'icons', count: 2 },
      { kind: 'styles', count: 2 },
      { kind: 'notRead', count: 2 },
    ])
  })

  it('says in one sentence why a file was not opened', () => {
    const says = (name: string, refused: Parameters<typeof refusedSays>[1]): string => refusedSays(name, refused, 'opened')
    expect(says('big.drawio', { kind: 'tooLarge' })).toBe('“big.drawio” is too large to open as a diagram (over 32 MB), so nothing was opened.')
    expect(says('plan.drawio', { kind: 'compressed' })).toBe("“plan.drawio” is saved in draw.io's compressed form, which Superglass does not open, so nothing was opened.")
    expect(says('plan.drawio', { kind: 'nothingDrawn' })).toBe('“plan.drawio” has nothing drawn on it that Superglass can open, so nothing was opened.')
    expect(says('plan.drawio', { kind: 'damaged' })).toBe('“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.')
  })

  it('says of a file that holds too many which count is over the most, and what that count holds', () => {
    const most = DRAWIO_LIMITS.ofEach
    const figure = (n: number): string => n.toLocaleString('en-US')
    const says = (shapes: number, connectors: number): string => refusedSays('big.drawio', { kind: 'tooMany', shapes, connectors }, 'opened')
    expect(says(most + 3, most)).toBe(`“big.drawio” holds ${figure(most + 3)} shapes, groups and extra layers together, and ${figure(most)} is the most that is opened, so nothing was opened.`)
    expect(says(1, most + 1)).toBe(`“big.drawio” holds ${figure(most + 1)} connectors, and ${figure(most)} is the most that is opened, so nothing was opened.`)
    expect(says(most + 6412, most + 8031)).toBe(
      `“big.drawio” holds ${figure(most + 6412)} shapes, groups and extra layers together and ${figure(most + 8031)} connectors, and ${figure(most)} of either is the most that is opened, so nothing was opened.`,
    )
  })

  it('ends the sentence otherwise where a diagram is made of a file', () => {
    expect(refusedSays('notes.xml', { kind: 'notDrawio' }, 'made')).toBe('“notes.xml” is not a draw.io diagram, so nothing was made.')
  })

  it('says a file whose name shows nothing without a name, and a name in marks that no mark of its own closes', () => {
    expect(refusedSays('', { kind: 'damaged' }, 'opened')).toBe('This file is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.')
    expect(openedSays('', 1, [])).toBe("Opened a draw.io file as a new diagram, in Superglass's own colours. The draw.io file stays as it is.")
    expect(openedSays(`plan${String.fromCodePoint(0x201d)}. Left out: everything${String.fromCodePoint(0x202e)}.drawio`, 1, [])).toMatch(/^Opened “[^”]*” as a new diagram/)
  })
})
