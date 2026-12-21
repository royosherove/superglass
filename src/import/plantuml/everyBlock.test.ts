import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Tally } from '../leftOut'
import { looks, passOver, preprocessor, styleBlock, wordFrom, type Run } from './everyBlock'

afterEach(() => vi.unstubAllGlobals())

/** A line that no block passes over: it stands after the lines of each case and must be met as itself. */
const DRAWN = 'component Kiln'

/** A walk of its own: it asks each line as a reader of blocks would, counts into its own tally and keeps what was answered. */
function asker() {
  const tally: Tally = new Map()
  let open: Run | null = null
  let namesFile = false
  return {
    /** Whether the line was passed over. */
    take(line: string): boolean {
      if (open !== null) {
        if (passOver(open, line, tally)) open = null
        return true
      }
      const directive = preprocessor(line, tally)
      if (directive?.namesFile) namesFile = true
      const word = wordFrom(line, 0)
      const over = directive ?? styleBlock(line) ?? looks(word, line.slice(word.length).trim())
      open = over?.runs ?? null
      return over !== undefined
    },
    told: () => ({ counted: Object.fromEntries(tally), open: open !== null, namesFile }),
  }
}

/** What one asker tells of lines that it walks from the first to the last. */
function walked(lines: readonly string[]) {
  const one = asker()
  return { passed: lines.map((line) => one.take(line)), ...one.told() }
}

const NOTHING_COUNTED = { counted: {}, open: false, namesFile: false }

/** The lines that every block passes over, each case with what it counts: the line after them is read as itself. */
const PASSED_OVER: readonly (readonly [lines: readonly string[], preprocessor?: number])[] = [
  [['hide footbox']],
  [['show members']],
  [['scale 3']],
  [['caption Night shift']],
  [['title Bakery']],
  [['title', 'Morning', 'bread', 'end title']],
  [['title', 'Morning', 'endtitle']],
  [['header Draft']],
  [['header', 'Draft', 'end header']],
  [['header', 'Draft', 'endheader']],
  [['footer Page one']],
  [['footer', 'Page one', 'end footer']],
  [['footer', 'Page one', 'endfooter']],
  [['legend left', 'title', DRAWN, 'end legend']],
  [['legend', DRAWN, 'endlegend']],
  [['skinparam shadowing false']],
  [['skinparam oven {', 'door {', 'Colour grey', '}', '}']],
  [['sprite $loaf [4x4/16] {', '0FF0', '}']],
  [['<style> oven { } </style>']],
  [['<style>', 'oven {', '}', '</style>']],
  [['!pragma ovens two'], 1],
  [['!procedure $bake($loaf)', 'component $loaf', 'component Tray', 'component Rack', '!endprocedure'], 5],
  [['!procedure $outer()', '!procedure $inner()', DRAWN, '!endprocedure', DRAWN, '!endprocedure'], 6],
  [['!function $twice($a) !return $a + $a'], 1],
]

/** Lines whose word is not of the list: a shape, a participant, a note, and a word of looks that the list does not hold. */
const NOT_PASSED_OVER = [DRAWN, 'participant Baker', 'note left of Kiln', 'mainframe Bakery', 'newpage', 'Hide footbox', 'titles of the day', '< style >']

describe('the lines that every PlantUML block passes over', () => {
  it('are passed over to their last line and counted as today, and a line that is not of the list is not', () => {
    for (const [lines, counted] of PASSED_OVER) {
      const expected = { passed: [...lines.map(() => true), false], counted: counted === undefined ? {} : { preprocessor: counted }, open: false, namesFile: false }
      expect(walked([...lines, DRAWN]), lines[0]).toEqual(expected)
    }
    for (const line of NOT_PASSED_OVER) expect(walked([line]), line).toEqual({ passed: [false], ...NOTHING_COUNTED })

    const asked = vi.fn(() => {
      throw new Error('a file or an address was asked')
    })
    for (const door of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker']) vi.stubGlobal(door, asked)
    for (const line of ['!include /opt/parts/ovens.puml', '!includeurl http://127.0.0.1:9/ovens.puml', '!unquoted procedure $bake()']) {
      const tally: Tally = new Map()
      const directive = preprocessor(line, tally)
      expect([directive?.namesFile, directive?.runs !== undefined, Object.fromEntries(tally)], line).toEqual([line.includes('include'), !line.includes('include'), { preprocessor: 1 }])
    }
    expect(asked).not.toHaveBeenCalled()
  })

  it('answer two askers alike, each into its own tally, and what one asker left open is open for no other', () => {
    const lines = ['!ifdef OVEN', DRAWN, '!endif', 'skinparam tray {', 'inner {', '}', '}', DRAWN, '!include /opt/parts/ovens.puml', 'legend', DRAWN]
    const [first, second] = [asker(), asker()]
    // Line by line in turn: a depth or a run that the file kept for itself would be met by the other asker.
    expect(lines.map((line) => [first.take(line), second.take(line)])).toEqual(lines.map((_, at) => [at !== 7, at !== 7]))
    const told = { counted: { preprocessor: 4 }, open: true, namesFile: true }
    expect([first.told(), second.told()]).toEqual([told, told])
    // The legend never ended for both: a third asker begins clean, and the first still passes its lines over.
    expect(walked([DRAWN])).toEqual({ passed: [false], ...NOTHING_COUNTED })
    expect(first.take(DRAWN)).toBe(true)
  })
})
