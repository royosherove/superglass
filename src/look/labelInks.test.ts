import { describe, expect, it } from 'vitest'
import { contrast } from '../model/colors'
import { createNode } from '../model/defaults'
import type { Color, NodeItem } from '../model/types'
import { asColorRanges, INK_RUNS_MOST, labelInks, SHELL_INKS, shellInksOn } from './labelInks'
import type { InkRun } from './labelInks'
import { lookGround, LOOKS, READS, shapeIntoLook } from './palette'

/**
 * The inks of a label whose style says `shell`: which run of its drawn words wears which colour, the two inks
 * by the ground that the words lie on, and the numbers that the renderer of the text takes. Every word here is
 * of a made-up bakery.
 */

const TEXT: Color = '#f5f7fb'
const DARK_GROUND: Color = '#1d1f24'
const PALE_GROUND: Color = '#dfe5ee'
const { soft: SOFT, accent: ACCENT } = shellInksOn(DARK_GROUND, TEXT)

const runs = (text: string, prompt?: string): Array<[number, Color]> | undefined =>
  labelInks(text, { inks: SHELL_INKS, prompt }, TEXT, DARK_GROUND)?.map((run: InkRun) => [run.start, run.colour])

describe('the rule of a shell over the words of a label as they are drawn', () => {
  it('a command is in the colour of the text with its sign in the accent ink, and an answer is in the soft ink', () => {
    expect(runs('$ bake rye\ntwo trays\n$ sell\nsold out', '$')).toEqual([[0, ACCENT], [1, TEXT], [11, SOFT], [21, ACCENT], [22, TEXT], [28, SOFT]])
  })

  it('a sign of several characters is one run', () => {
    expect(runs('quay ~ > ls\nrye  wheat', 'quay ~ >')).toEqual([[0, ACCENT], [8, TEXT], [12, SOFT]])
  })

  it('the first line is a command also where it does not begin with the sign', () => {
    expect(runs('bake rye\ntwo trays\n$ sell', '$')).toEqual([[0, TEXT], [9, SOFT], [19, ACCENT], [20, TEXT]])
  })

  it('with no prompt said the first line alone is a command', () => {
    expect(runs('bake rye\ntwo trays\n$ sell')).toEqual([[0, TEXT], [9, SOFT]])
  })

  it('answers that follow each other are one run, and so are lines of one command after another with no sign', () => {
    expect(runs('$ bake\nrye\nwheat\nspelt', '$')).toEqual([[0, ACCENT], [1, TEXT], [7, SOFT]])
    expect(runs('bake')).toEqual([[0, TEXT]])
  })

  it.each<[what: string, inks: string | undefined]>([
    ['says no word', undefined],
    ['says a word of a later build', 'rainbow'],
    ['says the word in capitals', 'SHELL'],
  ])('a style that %s is drawn in one ink: no run', (_what, inks) => {
    expect(labelInks('$ bake\nrye', { inks, prompt: '$' }, TEXT, DARK_GROUND)).toBeUndefined()
  })
})

describe('the bound of the runs of one label', () => {
  const commands = (count: number): string => Array.from({ length: count }, () => '$ bake').join('\n')

  it(`is ${INK_RUNS_MOST}`, () => {
    expect(INK_RUNS_MOST).toBe(400)
  })

  it('a label of exactly that many runs is drawn in its inks', () => {
    expect(runs(commands(INK_RUNS_MOST / 2), '$')).toHaveLength(INK_RUNS_MOST)
  })

  it('a label of more runs is drawn in one ink, whole', () => {
    expect(runs(commands(INK_RUNS_MOST / 2 + 1), '$')).toBeUndefined()
    expect(runs(commands(5_000), '$')).toBeUndefined()
  })
})

describe('the two inks by the ground that the words lie on', () => {
  const terminal = createNode({ concept: 'text-blocks-terminal', layerId: 'l' })
  const paleNote = createNode({ kind: 'note', layerId: 'l', style: { fill: PALE_GROUND, font: 'mono' } })
  const inLook = (node: NodeItem): Array<[string, Color]> => [
    ['as drawn', node.style.fill],
    ...LOOKS.map((look): [string, Color] => [`in the look ${look}`, shapeIntoLook(node, { palette: look, background: lookGround(look) }).style.fill]),
  ]
  const grounds: Array<[string, Color]> = [
    ...inLook(terminal).map(([where, fill]): [string, Color] => [`a Terminal ${where}`, fill]),
    ...inLook(paleNote).map(([where, fill]): [string, Color] => [`a pale note ${where}`, fill]),
    ...LOOKS.map((look): [string, Color] => [`the canvas of the look ${look}`, lookGround(look)]),
    ['white', '#ffffff'],
    ['black', '#000000'],
  ]

  it.each(grounds)('on %s (%s) both inks read as words do', (_where, ground) => {
    const { soft, accent } = shellInksOn(ground, '#808080')
    expect(contrast(soft, ground)).toBeGreaterThanOrEqual(READS.words)
    expect(contrast(accent, ground)).toBeGreaterThanOrEqual(READS.words)
  })

  it('the answers are grey and the sign is green, on a dark ground and on a pale one', () => {
    expect(shellInksOn(DARK_GROUND, TEXT)).toEqual({ soft: '#a4aebb', accent: '#6ee7a0' })
    expect(shellInksOn(PALE_GROUND, '#16181d')).toEqual({ soft: '#566170', accent: '#12703f' })
  })

  it('on a ground of the middle, where an ink of the table would not read, that ink is the colour of the text', () => {
    expect(shellInksOn('#8a94a3', '#000000')).toEqual({ soft: '#000000', accent: '#000000' })
  })
})

describe('the runs as the renderer of the text takes them', () => {
  it('each colour goes as the bytes of its linear value, under the place where its run starts', () => {
    expect(asColorRanges([{ start: 0, colour: '#ffffff' }, { start: 5, colour: '#808080' }, { start: 9, colour: '#000000' }])).toEqual({ 0: 0xffffff, 5: 0x373737, 9: 0x000000 })
  })

  it('a channel keeps its own curve', () => {
    expect(asColorRanges([{ start: 0, colour: '#ff8000' }])).toEqual({ 0: 0xff3700 })
  })
})
