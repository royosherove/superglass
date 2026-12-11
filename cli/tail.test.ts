import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatEvents } from './bench/agent'
import type { ChatEvent } from './bench/agent'
import { terminalTail } from './tail'
import type { TerminalTail } from './tail'

/** A tail that writes into `lines`, on a clock that a case moves. */
let lines: string[]
let tail: TerminalTail
/** How wide the terminal says it is. A case that is not about the width has one where every line fits. */
let columns: number | undefined

const did = (line: unknown, seq?: number): ChatEvent => ({ name: 'activity', data: seq === undefined ? { line } : { line, seq } })

const seconds = (count: number): void => {
  vi.advanceTimersByTime(count * 1000)
}

describe('the tail of an agent at work, at a terminal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    lines = []
    columns = 200
    tail = terminalTail({ write: (line) => lines.push(line), now: () => Date.now(), columns: () => columns })
  })

  afterEach(() => {
    tail.end()
    vi.useRealTimers()
  })

  it('writes each thing done with the time since the agent was asked', () => {
    seconds(4)
    tail.heard(did('Read the diagram'))
    seconds(3)
    tail.heard(did('Read package.json'))
    expect(lines).toEqual(['  0:04  Read the diagram', '  0:07  Read package.json'])
  })

  it('says the time as 0:07, 12:40 and 1:02:15', () => {
    const at = (after: number): string => {
      vi.setSystemTime(Date.now() + after * 1000)
      tail.heard(did('Read a file'))
      return lines.at(-1) ?? ''
    }
    expect(at(7)).toBe('  0:07  Read a file')
    expect(at(12 * 60 + 33)).toBe('  12:40  Read a file')
    expect(at(49 * 60 + 35)).toBe('  1:02:15  Read a file')
  })

  it('says Still working after 30 seconds without a line, and again each 30', () => {
    seconds(29)
    expect(lines).toEqual([])
    seconds(1)
    expect(lines).toEqual(['  0:30  Still working'])
    seconds(12)
    tail.heard(did('Added 6 shapes'))
    seconds(29)
    expect(lines).toEqual(['  0:30  Still working', '  0:42  Added 6 shapes'])
    seconds(31)
    expect(lines.slice(2)).toEqual(['  1:12  Still working', '  1:42  Still working'])
  })

  it('stops listing after 300 lines and says so once', () => {
    for (let step = 1; step <= 400; step += 1) tail.heard(did(`Read file ${step}`))
    expect(lines).toHaveLength(301)
    expect(lines[299]).toBe('  0:00  Read file 300')
    expect(lines[300]).toBe('  The list stops here, after 300 steps. The agent is still working.')
    seconds(30)
    expect(lines.slice(301)).toEqual(['  0:30  Still working'])
  })

  it('takes nothing from an event that is no activity, and nothing from data that is no object or has no line', () => {
    tail.heard({ name: 'text', data: { line: 'The answer as it is written' } })
    tail.heard({ name: 'done', data: null })
    for (const data of [null, 7, 'Read a file', ['Read a file'], {}, { line: 7 }, { line: ' \n ' }]) tail.heard({ name: 'activity', data })
    expect(lines).toEqual([])
  })

  it('says no line twice when the stream gives an event again', () => {
    tail.heard(did('Read the diagram', 2))
    tail.heard(did('Added 1 shape', 4))
    tail.heard(did('Read the diagram', 2))
    tail.heard(did('Added 1 shape', 4))
    tail.heard(did('Tidied the layout', 5))
    expect(lines).toEqual(['  0:00  Read the diagram', '  0:00  Added 1 shape', '  0:00  Tidied the layout'])
  })

  it('writes a line of an agent on one line, in letters alone, 120 units at the most', () => {
    tail.heard(did(`Read \u001b[2J\r\nDrew "x": 1 layer\u202e ${'a'.repeat(200)}`))
    expect(lines).toHaveLength(1)
    // oxlint-disable-next-line no-control-regex -- control characters are exactly what must not be there
    expect(lines[0]).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202e]/u)
    expect(lines[0].startsWith('  0:00  Read \\u001b[2J Drew "x": 1 layer\\u202e aaa')).toBe(true)
  })

  it('writes nothing after its end', () => {
    tail.heard(did('Read the diagram'))
    tail.end()
    tail.heard(did('Added 1 shape'))
    seconds(120)
    expect(lines).toEqual(['  0:00  Read the diagram'])
  })

  describe('of some width', () => {
    const blank = String.fromCodePoint(0x2800)
    const wide = String.fromCodePoint(0x6f22)
    const face = String.fromCodePoint(0x1f600)
    const escape = String.fromCodePoint(0x1b)
    const path = `Read ${'deep/'.repeat(30)}src/server/index.ts`
    const forged = `Read src/app.ts${blank.repeat(57)}superglass: The agent could not finish.`

    /** The columns that a terminal gives a line of these cases: two for the wide letter and for the face, one for every other. */
    const columnsOf = (line: string): number => Array.from(line).reduce((sum, letter) => sum + (letter === wide || letter === face ? 2 : 1), 0)

    /** What the tail writes for one line of an agent at a terminal that says `width`. */
    const writtenAt = (width: number | undefined, line: string): string => {
      columns = width
      tail.heard(did(line))
      return lines.at(-1) ?? ''
    }

    it.each([80, 100, 40])('at %i columns no written line is wider than the terminal less one column', (width) => {
      columns = width
      for (const line of [forged, wide.repeat(120), escape.repeat(120), face.repeat(60), path]) tail.heard(did(line))
      for (let step = 1; step <= 300; step += 1) tail.heard(did(`Read file ${step}`))
      seconds(30)
      // 300 lines, the sentence that the list stops, and Still working.
      expect(lines).toHaveLength(302)
      expect(Math.max(...lines.map(columnsOf))).toBe(width - 1)
    })

    it('cuts a line that is too wide in the middle: a path keeps the name of its file', () => {
      // At 80 columns the words have 71: 23 from the start, the ellipsis, the last 47.
      const cut = writtenAt(80, path)
      expect(cut).toBe(`  0:00  ${path.slice(0, 23)}…${path.slice(-47)}`)
      expect(cut.endsWith('/src/server/index.ts')).toBe(true)
    })

    it('writes a line that fits to the letter', () => {
      const fits = 'x'.repeat(71)
      expect(writtenAt(80, fits)).toBe(`  0:00  ${fits}`)
      expect(writtenAt(80, `${fits}y`)).toBe(`  0:00  ${'x'.repeat(23)}…${'x'.repeat(46)}y`)
    })

    it('counts a wide letter as two columns and a mark that is written out as its letters', () => {
      expect(writtenAt(80, wide.repeat(120))).toBe(`  0:00  ${wide.repeat(11)}…${wide.repeat(23)}`)
      const written = '\\u001b'.repeat(120)
      expect(writtenAt(80, escape.repeat(120))).toBe(`  0:00  ${written.slice(0, 23)}…${written.slice(-47)}`)
    })

    it.each([
      ['a Tai Xuan Jing sign', 0x1d306],
      ['a counting rod', 0x1d360],
      ['a Khmer letter that some terminals draw wide', 0x17a4],
      ['a private-use letter', 0xf8a1],
      ['a private-use letter of the last two planes', 0xf0000],
      ['a place that is kept for later pictographs', 0x1fc00],
    ])('counts %s as two columns', (_what, code) => {
      const sign = String.fromCodePoint(code)
      const words = 'superglass: The agent has failed.'
      // 36 signs and 33 letters would take 105 columns. The words have 71: 11 signs, the ellipsis, 7 signs and the letters.
      expect(writtenAt(80, `${sign.repeat(36)}${words}`)).toBe(`  0:00  ${sign.repeat(11)}…${sign.repeat(7)}${words}`)
    })

    it('leaves no half of a pair at the cut', () => {
      for (let before = 0; before <= 80; before += 1) {
        expect(writtenAt(80, `${'a'.repeat(before)}${face.repeat(40)}`)).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/)
      }
    })

    it('takes a width that is not known, or that is no finite number of 1 or more, as 80 columns and a width under 40 as 40', () => {
      const long = 'x'.repeat(100)
      for (const width of [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1]) expect(writtenAt(width, long)).toHaveLength(79)
      for (const width of [39, 1]) expect(writtenAt(width, long)).toHaveLength(39)
    })

    it('reads the width again at each line', () => {
      const long = 'x'.repeat(100)
      expect(writtenAt(60, long)).toHaveLength(59)
      expect(writtenAt(120, long)).toBe(`  0:00  ${long}`)
    })

    it('writes a line whose blanks are braille blanks on one row', () => {
      expect(writtenAt(80, forged)).toBe('  0:00  Read src/app.ts superglass: The agent could not finish.')
      tail.heard(did(blank.repeat(10)))
      expect(lines).toHaveLength(1)
    })
  })
})

describe("a chat's events, as the command reads them", () => {
  it('reads the data of a line of a thing done alone, and of no block over 4,096 units', async () => {
    const blocks = [
      'event: hello\ndata: {"chatId":"c"}',
      'event: text\ndata: {"delta":"The answer as it is written"}',
      'event: activity\ndata: {"line":"Read a\u2028b","seq":1}',
      `event: activity\ndata: {"line":"${'x'.repeat(4096)}"}`,
      'event: activity\ndata: {"line":',
      'event: activity\ndata: [1]',
      'event: done\ndata: {"ok":true}',
    ]
    const stream = createServer((_request, answer) => {
      answer.writeHead(200, { 'Content-Type': 'text/event-stream' })
      answer.end(blocks.map((block) => `${block}\n\n`).join(''))
    })
    await new Promise<void>((resolve) => stream.listen(0, '127.0.0.1', resolve))
    try {
      const events: ChatEvent[] = []
      for await (const event of chatEvents(`http://127.0.0.1:${(stream.address() as AddressInfo).port}/`, new AbortController().signal)) events.push(event)
      expect(events).toEqual([
        { name: 'hello', data: null },
        { name: 'text', data: null },
        { name: 'activity', data: { line: 'Read a\u2028b', seq: 1 } },
        { name: 'activity', data: null },
        { name: 'activity', data: null },
        { name: 'activity', data: [1] },
        { name: 'done', data: null },
      ])
    } finally {
      await new Promise((resolve) => stream.close(resolve))
    }
  })
})
