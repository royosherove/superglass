import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../../look/mono'
import { accountIdLine } from '../../model/accountId'
import { createNode } from '../../model/defaults'
import { widestOf } from '../../model/letters'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { Box } from '../factory/plateLayout'
import { BUNDLED_CODE_RANGES, bundledAdvance, estimatedAdvance } from '../nodes/fontMetrics'
import { cornerLabelWidth } from '../nodes/labelLayout'
import { fontVariant, layoutText } from '../nodes/textFit'
import { LINK_LINE_MOST, lineInRoom, lineUnderSaid, linkSaid, measuredLine, nameBlocks } from './nameLink'
import { layOutNames, lineWidth, NAME_FLOOR, nameBlock, wordsOnTwoLines } from './nameRules'
import { roomInZone } from './titleMark'
import type { NameAsk, NameStage } from './nameRules'

const diagram = (linkedDiagram?: string) => ({ concept: LINKED_DIAGRAM_CONCEPT, linkedDiagram })
const WORKSPACE = new Map([
  ['payments', 'Payments'],
  ['long', 'Payments and ledgers of every team of the company'],
  ['spaced', '  Team\n  ledger  '],
])
const letters = (text: string | null): number => Array.from(text ?? '').length

describe('what a readable name says of its shape’s link', () => {
  it('is the host of a web address, and the name of a diagram of the workspace', () => {
    expect(linkSaid(diagram('https://example.com/d.superglass.json'), WORKSPACE)).toBe('example.com')
    expect(linkSaid(diagram('payments.superglass.json'), WORKSPACE)).toBe('Payments')
  })

  it('is nothing for a Diagram shape with no link, and for any other shape', () => {
    expect(linkSaid(diagram(), WORKSPACE)).toBeNull()
    expect(linkSaid({ concept: 'service', linkedDiagram: 'payments.superglass.json' }, WORKSPACE)).toBeNull()
  })

  it('cuts a host of 253 letters to its end, which says whose it is', () => {
    const host = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(42)}.last-label.example`
    expect(host).toHaveLength(253)
    const said = linkSaid(diagram(`https://${host}/d.superglass.json`), WORKSPACE)
    expect(said).toBe('…dddddddd.last-label.example')
    expect(letters(said)).toBe(LINK_LINE_MOST)
  })

  it('cuts a long name of a diagram at its end', () => {
    const said = linkSaid(diagram('long.superglass.json'), WORKSPACE)
    expect(said).toBe('Payments and ledgers of eve…')
    expect(letters(said)).toBe(LINK_LINE_MOST)
    expect(letters(linkSaid(diagram('n.superglass.json'), new Map([['n', 'N'.repeat(200)]])))).toBe(LINK_LINE_MOST)
  })

  it('is one line: the white space around it is gone and a line break in it is a space', () => {
    expect(linkSaid(diagram('spaced.superglass.json'), WORKSPACE)).toBe('Team ledger')
  })
})

describe('what a readable name says of an account zone under its own', () => {
  const account = (accountId?: string, concept = 'aws-account') => ({ concept, accountId })

  it('is the id of the account, and nothing for a zone with no id and for a shape that is no account zone', () => {
    expect(lineUnderSaid(account('123456789012'), WORKSPACE)).toBe('123456789012')
    expect(lineUnderSaid(account('my-project-42', 'cloud-account'), null)).toBe('my-project-42')
    expect(lineUnderSaid(account(), WORKSPACE)).toBeNull()
    expect(lineUnderSaid(account('123456789012', 'service'), WORKSPACE)).toBeNull()
  })

  it('keeps the beginning of an id that is longer than the line may be, and no half of a letter', () => {
    expect(lineUnderSaid(account('x'.repeat(40)), WORKSPACE)).toBe(`${'x'.repeat(LINK_LINE_MOST - 1)}…`)
    const accented = `e${String.fromCodePoint(0x0301)}`
    expect(lineUnderSaid(account(`${'a'.repeat(26)}${accented.repeat(7)}`), WORKSPACE)).toBe(`${'a'.repeat(26)}${accented}…`)
  })

  it('is the link of a Diagram shape as before', () => {
    expect(lineUnderSaid(diagram('payments.superglass.json'), WORKSPACE)).toBe('Payments')
    expect(lineUnderSaid(diagram(), WORKSPACE)).toBeNull()
  })
})

describe('the line of an id under the title of a zone', () => {
  it('counts no character narrower than a font draws it: the label font in its four weights, the monospace font, and the widths assumed for the rest', () => {
    const narrower: Array<[code: number, variant: string]> = []
    for (const variant of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      for (const [from, to] of BUNDLED_CODE_RANGES) {
        for (let code = from; code <= to; code++) if ((bundledAdvance(code, variant) ?? 0) > widestOf(String.fromCodePoint(code))) narrower.push([code, variant])
      }
    }
    expect(narrower).toEqual([])
    for (let code = 0x20; code < 0x7f; code++) expect(widestOf(String.fromCodePoint(code))).toBeGreaterThanOrEqual(MONO_ADVANCE * 1000)
    for (const code of [0x391, 0x416, 0x5d0, 0x627, 0x2192, 0x6f22, 0x1f468]) expect(widestOf(String.fromCodePoint(code))).toBeGreaterThanOrEqual(estimatedAdvance(code))
  })

  it('is never wrapped: at the real widths of its letters it fits the row that the count of letters holds it to', () => {
    const letters = (code: number): string => Array.from({ length: 40 }, (_, at) => String.fromCodePoint(code + (at % 20))).join('')
    const ids = ['W'.repeat(40), '4'.repeat(40), '%'.repeat(40), 'my project id with-hyphens and 9 spaces', '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d', letters(0x05d0), letters(0x6f22)]
    for (const [width, fontSize] of [[120, 10], [192, 15], [440, 15], [900, 40]]) {
      for (const bold of [false, true]) {
        for (const accountId of ids) {
          const shape = createNode({ id: 'z', layerId: 'l', concept: 'aws-account', label: 'Payments' })
          const zone = { ...shape, accountId, size: { ...shape.size, width }, style: { ...shape.style, fontSize, bold } }
          const room = cornerLabelWidth(zone.size, fontSize)
          const block = layoutText(accountIdLine(zone)!, fontSize, room, fontVariant(bold, false))
          expect([accountId, width, bold, block.lines, block.width <= room]).toEqual([accountId, width, bold, 1, true])
        }
      }
    }
  })
})

describe('the two blocks a readable name is asked by', () => {
  // Five pixels a letter at the floor's size, and a pixel of rim each side.
  const widthOf = (line: string): number => line.length * 5
  const blocks = (own: string[], link: string | null) => nameBlocks(own, link, 'under', 11, widthOf)

  it('a name with a link stands on its own line with the link’s under it; its second block is its own line alone', () => {
    expect(blocks(['Diagram'], 'example.com')).toEqual({
      first: { lines: ['Diagram', 'example.com'], width: 57, height: 29 },
      second: { lines: ['Diagram'], width: 37, height: 16 },
    })
  })

  it('the title of an account zone stands with the id under it, and alone in its second block: the id is the first to go', () => {
    const blocks = nameBlocks(['Payments'], '123456789012', 'corner', 11, widthOf)
    expect([blocks.first.lines, blocks.second?.lines]).toEqual([['Payments', '123456789012'], ['Payments']])
  })

  it('the own words of a name with a link are not broken at a space as well', () => {
    expect(blocks(['Payments ledger'], 'example.com').second).toEqual({ lines: ['Payments ledger'], width: 77, height: 16 })
  })

  it('a name with no link is as it was: its own lines, and its words on two where it has several on one', () => {
    expect(blocks(['Diagram'], null)).toEqual({ first: { lines: ['Diagram'], width: 37, height: 16 }, second: null })
    expect(blocks(['AWS Bedrock'], null)).toEqual({
      first: { lines: ['AWS Bedrock'], width: 57, height: 16 },
      second: wordsOnTwoLines(['AWS Bedrock'], 'under', 11, widthOf),
    })
  })

  describe('on the stage', () => {
    const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
    const ask = (id: string, x: number, more: Partial<NameAsk>): NameAsk => ({ id, width: 54, height: 16, lies: 'under', shape: box(x, 300, 24, 24), ...more })
    // Three shapes in a row, their middles 50 px apart: under the middle one the names of the outer two leave
    // 46 px. A bar over the row: no name stands over its shape; beside it a name would be nearer a neighbour's.
    const west = ask('west', 250, {})
    const east = ask('east', 350, {})
    const { first, second } = blocks(['Diagram'], 'example.com')
    const linked = (more: Partial<NameAsk> = {}): NameAsk => ask('linked', 300, { width: first.width, height: first.height, onTwoLines: second!, ...more })
    const row: NameStage = { frame: { width: 932, height: 614 }, before: [box(220, 262, 184, 34)], signs: [], tabs: [], lines: [], shapes: [west, east, linked()].map((each) => ({ id: each.id, box: each.shape })) }

    it('where the two lines find no free place, the name stands on its own line alone', () => {
      const put = layOutNames([west, east, linked()], row).names.get('linked')
      expect(put).toMatchObject({ place: 'under', box: box(294, 327, 37, 16), twoLines: true, hand: false, forced: false })
    })

    it('with room for both it stands on the two', () => {
      const alone: NameStage = { ...row, shapes: [{ id: 'linked', box: linked().shape }] }
      const put = layOutNames([linked()], alone).names.get('linked')
      expect(put).toMatchObject({ place: 'under', box: box(284, 327, 57, 29), hand: false })
      expect(put?.twoLines).toBeUndefined()
    })

    it('in hand it says both, whatever room there is', () => {
      const put = layOutNames([west, east, linked({ hand: true })], row).names.get('linked')
      expect(put).toMatchObject({ hand: true, box: { width: 57, height: 29 } })
      expect(put?.twoLines).toBeUndefined()
    })
  })
})

describe('the line under the title of a zone, cut for the zone as it is seen', () => {
  /** How wide a line is painted at the floor of readable names, by the table of the label font. */
  const painted = (line: string): number => lineWidth(line, NAME_FLOOR, fontVariant(false, false))
  /** The rim of a block of a name, which the room of its lines is less by. */
  const RIM = nameBlock([0], NAME_FLOOR).width
  /** The room in a zone that is `wide` units wide and seen at this zoom, its north-west corner at (300, 200). */
  const roomAt = (wide: number, zoom: number, picture = 0): number =>
    roomInZone(
      [
        { x: 300, y: 200 },
        { x: 300 + wide * zoom, y: 200 },
        { x: 300 + wide * zoom, y: 200 + 240 * zoom },
        { x: 300, y: 200 + 240 * zoom },
      ],
      picture,
    )
  const IDS = ['W'.repeat(40), 'M4W8'.repeat(7), '123456789012', 'i'.repeat(40), '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d']
  const cases = IDS.flatMap((id) => [1, 0.42, 0.25].map((zoom) => [id, zoom] as const))

  it.each(cases)('the id %s at the zoom %f ends inside its zone, measured as it is painted', (id, zoom) => {
    const said = lineUnderSaid({ concept: 'aws-account', accountId: id }, null)!
    const room = roomAt(420, zoom) - RIM
    const line = lineInRoom(measuredLine(said, painted), room)
    expect(painted(line)).toBeLessThanOrEqual(room)
    // What fits is whole; what does not keeps its beginning before the dots, and no letter that would fit is taken.
    if (painted(said) <= room) expect(line).toBe(said)
    else {
      expect(line.endsWith('\u2026')).toBe(true)
      const kept = line.slice(0, -1)
      expect(said.startsWith(kept)).toBe(true)
      expect(painted(`${said.slice(0, kept.length + 1)}\u2026`)).toBeGreaterThan(room)
    }
  })

  it('wide letters are cut sooner than narrow ones in the same zone', () => {
    const room = roomAt(420, 0.42) - RIM
    const kept = (id: string) => lineInRoom(measuredLine(id, painted), room).length
    expect(kept('W'.repeat(28))).toBeLessThan(kept('i'.repeat(28)))
    expect(lineInRoom(measuredLine('123456789012', painted), room)).toBe('123456789012')
  })

  it('keeps three letters before the dots however little of the zone is seen, and all of a line of three', () => {
    expect(lineInRoom(measuredLine('W'.repeat(40), painted), roomAt(420, 0.02) - RIM)).toBe('WWW\u2026')
    expect(lineInRoom(measuredLine('W'.repeat(40), painted), -50)).toBe('WWW\u2026')
    expect(lineInRoom(measuredLine('123', painted), -50)).toBe('123')
  })

  it('has less room where a picture stands before the title, and ends the names\u2019 inset before the east edge', () => {
    expect(roomAt(420, 0.5)).toBe(201)
    expect(roomAt(420, 0.5, 19)).toBe(182)
  })

  it('leaves no blank before the dots and parts no letter of several characters', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    expect(lineInRoom(measuredLine('12 456789012345678901234567890', painted), painted('12 4') + 2)).toBe('12\u2026')
    expect(lineInRoom(measuredLine(family.repeat(12), painted), 60)).toBe(`${family.repeat(3)}\u2026`)
  })
})
