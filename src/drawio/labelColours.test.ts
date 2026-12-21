import { describe, expect, it } from 'vitest'
import { READS } from '../look/palette'
import { contrast, isHexColor } from '../model/colors'
import { DEFAULT_SETTINGS } from '../model/defaults'
import type { EdgeItem } from '../model/types'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, cell, drawn, holdsOfEveryFixture, opened } from './testing/file'

const CANVAS = DEFAULT_SETTINGS.background

/** The two shapes that every connector of these rows joins. */
const ENDS = [box('k', 'Kiln', 0, 0), box('g', 'Glaze', 320, 0)]

/** A connector from the kiln to the glaze, with a label of its own unless it is given none. */
const fired = (id: string, style: string, label = 'fired'): string => arrow(`line-${id}`, 'k', 'g', style, label)

/** A cell that stands on a connector as its label. */
const tag = (id: string, connector: string, style = ''): string =>
  cell(`id="${id}" value="cooled" style="edgeLabel;${style}" vertex="1" connectable="0" parent="line-${connector}"`, '<mxGeometry relative="1" as="geometry"/>')

/** What the label of each connector keeps: the colour of its words, then that of its plate. */
const worn = (edges: EdgeItem[]): Array<[string | undefined, string | undefined]> => edges.map(({ style }) => [style.textColor, style.textBackground])

/** The words of a kept colour are read on what they stand on. */
const readsOn = (words: string, on: string): boolean => contrast(words, on) >= READS.words

describe('the colours of the label of a connector of a draw.io file', () => {
  it('opens a label that is the value of its connector in the text colour and on the background that the style says, in three digits and in six, by the last of a key that is written twice, and counts nothing', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        ...ENDS,
        fired('t', 'fontColor=#f2b84b;'),
        fired('p', 'labelBackgroundColor=#7a2e52;'),
        fired('b', 'fontColor=#fff4d6;labelBackgroundColor=#7a2e52;'),
        fired('s', 'labelBackgroundColor=#274;fontColor=#fe9;'),
        fired('l', 'fontColor=#fe9;labelBackgroundColor=#274;labelBackgroundColor=#7a2e52;fontColor=#fff4d6;'),
      ),
    )
    expect(worn(edges)).toEqual([
      ['#f2b84b', undefined],
      [undefined, '#7a2e52'],
      ['#fff4d6', '#7a2e52'],
      ['#fe9', '#274'],
      ['#fff4d6', '#7a2e52'],
    ])
    expect(leftOut).toEqual([])
    expect([readsOn('#f2b84b', CANVAS), readsOn('#fff4d6', '#7a2e52'), readsOn('#fe9', '#274')]).toEqual([true, true, true])
  })

  it('keeps no colour for a label that is a cell of its own, neither of the style of that cell nor of the style of its connector: it opens as the same file without those colours', async () => {
    const both = 'fontColor=#fff4d6;labelBackgroundColor=#7a2e52;'
    const coloured = await opened(drawn(...ENDS, fired('c', '', ''), tag('c1', 'c', both), fired('d', both, ''), tag('d1', 'd')))
    const plain = await opened(drawn(...ENDS, fired('c', '', ''), tag('c1', 'c'), fired('d', '', ''), tag('d1', 'd')))
    expect(coloured.edges.map((edge) => edge.label)).toEqual(['cooled', 'cooled'])
    expect(coloured.edges).toEqual(plain.edges)
    expect(worn(coloured.edges)).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ])
    expect(coloured.leftOut).toEqual(plain.leftOut)
    expect(coloured.leftOut).toEqual([])
  })

  it('leaves a white, a black and a grey plate to the app, and black or white words that stand on no kept plate, and counts none of them; black words on a kept light plate are kept', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        ...ENDS,
        fired('w', 'labelBackgroundColor=#ffffff;'),
        fired('n', 'labelBackgroundColor=#000;'),
        fired('y', 'labelBackgroundColor=#8c8c8c;'),
        fired('i', 'fontColor=#000000;'),
        fired('j', 'fontColor=#fff;'),
        fired('u', 'fontColor=#000000;labelBackgroundColor=#ffffff;'),
        fired('v', 'fontColor=#000000;labelBackgroundColor=#ffe9a8;'),
      ),
    )
    expect(worn(edges)).toEqual([...Array.from({ length: 6 }, () => [undefined, undefined]), ['#000000', '#ffe9a8']])
    expect(leftOut).toEqual([])
  })

  it('drops a text colour that is just under the contrast of words on its kept plate, or on the canvas where it has none, and counts its connector once; one that is just over is kept; a connector whose line and whose words both do not read is counted once', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        ...ENDS,
        fired('a', 'fontColor=#ffe1d3;labelBackgroundColor=#2f6f8f;'),
        fired('b', 'fontColor=#ffe2d4;labelBackgroundColor=#2f6f8f;'),
        fired('c', 'fontColor=#d66b40;'),
        fired('d', 'fontColor=#d76b40;'),
        fired('e', 'strokeColor=#3d2a66;fontColor=#3d2a66;'),
      ),
    )
    expect(worn(edges)).toEqual([
      [undefined, '#2f6f8f'],
      ['#ffe2d4', '#2f6f8f'],
      [undefined, undefined],
      ['#d76b40', undefined],
      [undefined, undefined],
    ])
    expect(edges.map((edge) => edge.style.color)).toEqual(['auto', 'auto', 'auto', 'auto', 'auto'])
    expect(leftOut).toEqual([{ kind: 'styles', count: 3 }])
    expect([readsOn('#ffe1d3', '#2f6f8f'), readsOn('#ffe2d4', '#2f6f8f'), readsOn('#d66b40', CANVAS), readsOn('#d76b40', CANVAS), readsOn('#3d2a66', CANVAS)]).toEqual([false, true, false, true, false])
    expect(contrast('#3d2a66', CANVAS) < READS.line).toBe(true)
  })

  it('keeps neither colour for a connector with no label, whatever its style says, and counts nothing', async () => {
    const { edges, leftOut } = await opened(
      drawn(...ENDS, fired('a', 'fontColor=#fff4d6;labelBackgroundColor=#7a2e52;', ''), fired('b', 'fontColor=#3d2a66;labelBackgroundColor=teal;', '')),
    )
    expect(worn(edges)).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ])
    expect(leftOut).toEqual([])
  })

  it('keeps no colour that is written as a name or as a function of two colours, and counts each such connector once; none, default and nothing count nothing', async () => {
    const { edges, leftOut } = await opened(
      drawn(
        ...ENDS,
        fired('a', 'fontColor=crimson;'),
        fired('b', 'labelBackgroundColor=teal;'),
        fired('c', 'fontColor=crimson;labelBackgroundColor=teal;'),
        fired('d', 'labelBackgroundColor=light-dark(#7a2e52,#274);fontColor=light-dark(#fff4d6,#fe9);'),
        fired('e', 'labelBackgroundColor=none;fontColor=default;'),
        fired('f', 'labelBackgroundColor=;fontColor=none;'),
        fired('g', 'labelBackgroundColor=default;fontColor=;'),
        fired('h', 'labelBackgroundColor=teal;labelBackgroundColor=none;'),
      ),
    )
    expect(worn(edges)).toEqual(Array.from({ length: 8 }, () => [undefined, undefined]))
    expect(leftOut).toEqual([{ kind: 'styles', count: 4 }])
  })

  it('keeps no colour of a style that is longer than a style may be, or that lost a reference of XML, and counts each as the same style does that says no plate', async () => {
    const letters = 'a'.repeat(DRAWIO_LIMITS.megabyte)
    const styles = (plate: string): string[] => [`${plate}=#7a2${letters};fontColor=#fff4d6;`, `fontColor=#fff&bogus;4d6;${plate}=#7a2&bogus;e52;`, `${plate}=#7a2e52;fontColor=#fff4d6;dashed=1&bogus;`]
    const file = (plate: string): string => drawn(...ENDS, ...styles(plate).map((style, at) => fired(`m${at}`, style)))
    const said = await opened(file('labelBackgroundColor'))
    const unsaid = await opened(file('labelBackdropTint'))
    expect(worn(said.edges)).toEqual(Array.from({ length: 3 }, () => [undefined, undefined]))
    expect(said.edges).toEqual(unsaid.edges)
    expect(said.leftOut).toEqual(unsaid.leftOut)
    expect(said.count('notRead')).toBe(3)
  })

  it('keeps a line that reads as a line and not as words where its label wears a text colour or a plate of its own; where the words wear the colour of the line it is dropped and counted', async () => {
    const line = 'strokeColor=#d66b40;'
    const { edges, leftOut } = await opened(
      drawn(
        ...ENDS,
        fired('a', `${line}fontColor=#f2b84b;`),
        fired('b', `${line}labelBackgroundColor=#7a2e52;`),
        fired('c', line),
        fired('d', `${line}labelBackgroundColor=#ffffff;`),
        fired('e', `${line}fontColor=#3d2a66;`),
        fired('f', `${line}fontColor=#f2b84b;labelBackgroundColor=#7a2e52;`, ''),
        tag('f1', 'f', 'fontColor=#f2b84b;labelBackgroundColor=#7a2e52;'),
        fired('g', line, ''),
      ),
    )
    expect(edges.map((edge) => edge.style.color)).toEqual(['#d66b40', '#d66b40', 'auto', 'auto', 'auto', 'auto', '#d66b40'])
    expect(leftOut).toEqual([{ kind: 'styles', count: 4 }])
    const rust = contrast('#d66b40', CANVAS)
    expect(rust >= READS.line && rust < READS.words).toBe(true)
  })

  it('opens a shape that says a background of its label as the same shape that says none, in a form that is taken and in one that is not, and counts it the same', async () => {
    const shapes = (plate: string): string => drawn(box('k', 'Kiln', 0, 0, `fillColor=#2f6f8f;${plate}`), box('g', 'Glaze', 320, 0, `text;${plate}`), box('r', 'Rack', 0, 200, `ellipse;fontColor=#ffe2d4;fillColor=#2f6f8f;${plate}`))
    const none = await opened(shapes(''))
    for (const plate of ['labelBackgroundColor=#7a2e52;', 'labelBackgroundColor=teal;', 'labelBackgroundColor=#ffffff;', 'labelBackgroundColor=none;']) {
      const said = await opened(shapes(plate))
      expect(said.nodes).toEqual(none.nodes)
      expect(said.leftOut).toEqual(none.leftOut)
    }
    expect(none.leftOut).toEqual([])
  })

  it('keeps both colours on every connector of a file that holds as many as a file may', async () => {
    const lines = Array.from({ length: DRAWIO_LIMITS.ofEach }, (_, at) => fired(`c${at}`, 'fontColor=#fff4d6;labelBackgroundColor=#7a2e52;', `batch ${at}`))
    const { edges, leftOut } = await opened(drawn(...ENDS, ...lines))
    expect(edges.length).toBe(DRAWIO_LIMITS.ofEach)
    expect(edges.every(({ style }) => style.textColor === '#fff4d6' && style.textBackground === '#7a2e52')).toBe(true)
    expect(leftOut).toEqual([])
  })

  it('lays no word of a file on a label: every colour that is kept is the sign and three or six digits', async () => {
    const hostile = ['#7a2e52;', '#7a2e52ff', 'rgb(122,46,82)', '#7a2e5', 'url(#7a2e52)', '#7A2E52 ', 'var(--plate)', '#7a2e52/*', '7a2e52']
    const { edges } = await opened(drawn(...ENDS, ...hostile.flatMap((value, at) => [fired(`p${at}`, `labelBackgroundColor=${value}`), fired(`t${at}`, `fontColor=${value}`)])))
    for (const [words, plate] of worn(edges)) for (const kept of [words, plate]) expect(kept === undefined || isHexColor(kept)).toBe(true)
    expect(worn(edges).flat().filter((kept) => kept !== undefined && !/^#[0-9a-f]{6}$/i.test(kept))).toEqual([])
  })

  holdsOfEveryFixture()
})
