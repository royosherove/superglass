import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * No row holds a time read of a clock under a bound outside `itByTheClock` (./time.ts), but for the rows of
 * `ROWS_THAT_STAY` below. A ROW THAT IS FOUND HERE AND NOT NAMED THERE holds what its code does by a
 * count, or becomes a row of `itByTheClock`: it is not added to the list.
 *
 * What is read, line by line: a row from its `it(` to its closing brace or the next row; a name set from a clock
 * (performance.now, Date.now, the readers of ./time.ts) or from such a name; an `expect` of a clock or of such a
 * name that is held under a bound. Not seen: a time that a helper of the test file hands back, and a measure that
 * is held over a bound (a wait that must last). The rows of ./time.test.ts try the clocks themselves.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CLOCK = /performance\.now\(\)|Date\.now\(\)|\b(?:quickestOf|quickestAndLast|steadyMs|processorMs)\(/
const ROW = /^(\s*)(it|test|itByTheClock)(?:\.\w+)*[(<]\s*(?:(['"`])(.*?)\3)?/
const SETS = /^\s*(?:const|let)\s+(\w+|\{[^}]*\}|\[[^\]]*\])[^=]*=\s*(.*)$/
const UNDER = /expect\((.*)\)\.toBeLessThan(?:OrEqual)?\(/

/** The rows of a test file that hold a time by the clock under a bound outside `itByTheClock`, by their titles. */
function heldByTheClock(text: string): string[] {
  const lines = text.split('\n')
  const found = new Set<string>()
  lines.forEach((opening, at) => {
    const row = ROW.exec(opening)
    if (!row || row[2] === 'itByTheClock') return
    const times: string[] = []
    const ofAClock = (code: string): boolean => CLOCK.test(code) || times.some((name) => new RegExp(`\\b${name}\\b`).test(code))
    for (let line = at; line < lines.length; line++) {
      const next = line > at ? ROW.exec(lines[line]) : null
      if (line > at && (lines[line].startsWith(`${row[1]}}`) || (next && next[1].length <= row[1].length))) break
      const set = SETS.exec(lines[line])
      if (set && ofAClock(set[2])) times.push(...(set[1].match(/\w+/g) ?? []))
      const held = UNDER.exec(lines[line])
      if (held && ofAClock(held[1])) found.add(row[4] ?? opening.trim())
    }
  })
  return [...found].sort()
}

/**
 * The rows that stay, by their file and their title, each with its margin: how far under its bound the time stood
 * at its nearest, in hundredths of the bound, over several runs on one busy machine in December 2026. Each stood
 * ten times and more under its bound (90 and over). A row that moves its clock itself says so in place of a margin.
 */
const ROWS_THAT_STAY: Record<string, Record<string, number | string>> = {
  'server/connect.test.ts': {
    'answers in its usual time where a named pipe stands at SKILL.md of a folder under an earlier name in an agent\\': 99.6,
  },
  'server/outside.test.ts': {
    'gives up on a host that never answers, when the time is up': 97.0,
  },
  'server/viewReach.test.ts': {
    'is answered as today, at once, where the page is of a build that does not answer': 99.9,
  },
  'src/api/document/markdown.test.ts': {
    'answers a line of a million such marks with one letter at its end within a second': 98.7,
  },
  'src/api/startsAgain.test.ts': {
    'a story of 399 steps of 100 hops that say it is refused at its first such step, and the document is as it was': 99.5,
  },
  'src/art/art.test.ts': {
    'takes no time over text made to keep it busy: a dropped file, pasted text and the API get the same protection as a document': 97.0,
  },
  'src/art/importSvg.bounds.test.ts': {
    'is read within a second where it holds 49,960 comments that never close': 98.8,
    'is read within a second where its style holds 66,000 comments that never close': 98.0,
    'it.each([': 98.0,
  },
  'src/commands/palette/order.test.ts': {
    'cost no more than the typing is long: fifty thousand characters of marks and blanks before one last letter are read in well under a tenth of a second': 95.4,
  },
  'src/definition/oneLine.test.ts': {
    'it.each(hostile)(\'%s is answered within a second\', (_what, line) => {': 98.0,
  },
  'src/definition/write.test.ts': {
    'writes ${MOST.slots} slots in bounded time and refuses one more in a sentence': 97.9,
  },
  'src/export/flat/pdfPlain.test.ts': {
    'reads a long text once: a megabyte of openings that are none, and of quotation marks in the root, is told at once': 98.5,
  },
  'src/export/pdf.outside.test.ts': {
    'asks the pattern of the plainest address as long as the longest that reaches it within a second: that is how an address which the flat drawing does not write is reckoned': 97.2,
  },
  'src/extend/format.test.ts': {
    'a text of 2 MB, by its length and before its kind reads it': 99.2,
  },
  'src/factory/engine/measures.test.ts': {
    'adds office hours up over any length of time without walking it day by day': 100.0,
    'reads a wait of any length at a desk that keeps office hours, at a cost that does not grow with it': 99.5,
  },
  'src/factory/engine/rules2.test.ts': {
    'R19: the same when the shape takes no time, and when two shapes call each other': 99.9,
    'both built-in scenarios end on every example: none is too big, and one piece of work is finished in well under a second': 95.8,
  },
  'src/factory/lenses/badge.test.ts': {
    'answers ten thousand times in well under a frame each': 99.0,
  },
  'src/factory/traces/reading.test.ts': {
    'reads a time as a string of digits or as a whole number, and nothing else': 100.0,
  },
  'src/geometry/homeLoopLayout.test.ts': {
    'the third shape of a loop among ten loops at one home is dragged: no move takes over 8 ms of layout': 96.6,
  },
  'src/geometry/routing.around.test.ts': {
    'keeps a drawing of some thirty shapes free of connectors through shapes, quickly': 99.5,
  },
  'src/model/factory.test.ts': {
    'looks at a hub with a connector each way to every shape around it once, not once for each of them': 95.8,
    'ten thousand shapes and as many connectors resolve in a moment, and again in no time': 94.9,
    'ten thousand stores round one loop, a doer stored on each: what each would be with nothing stored, without walking the loop for each': 90.3,
  },
  'src/openFactory/secrets.test.ts': {
    'finds nothing in a harmless line as large as a file may be, in under a second': 99.4,
  },
  'src/persistence/validate.artwork.test.ts': {
    'reads a picture that many shapes share once, and the shapes share the text': 98.2,
    'takes no time over text made to keep the artwork parser busy': 90.9,
  },
  'src/persistence/validate.values.test.ts': {
    'checks a large picture quickly': 97.5,
  },
  'src/publicGuard.test.ts': {
    'searches no long line for a heading: sixty thousand blanks after a hash take under a second': 96.7,
  },
  'src/scene/homeLoops/labelPlace.test.ts': {
    'on a loop a thousand times as long the text is found as near to its arrowhead, at no more places than on a short one': 100.0,
  },
  'src/scene/overlay/dropFiles.test.ts': {
    'a name that repeats the mark of a copy many times and is no saved diagram’s is asked at once: the pattern reads each mark one way': 100.0,
  },
  'src/scene/overlay/importSvg.test.ts': {
    'stops reading a file that multiplies itself without end': 92.4,
  },
  'src/scene/poseShows.test.ts': {
    'reckons 2,000 shapes in a time that does not grow with their square': 93.2,
  },
  'src/tutorials/engine.test.ts': {
    'waits a moment only for hands that do not rest while the drawing is put back: the card\\': 94.9,
  },
  'src/ui/phases/ChipSeat.test.tsx': {
    'names the corner this browser keeps and is told no distance; in the first frame with a stage it stands in that corner, long before its next look, and then asks for no frame more': 'the row moves its clock itself, frame by frame',
  },
}

describe('the rows that hold a time by the clock under a bound', () => {
  it('are rows of itByTheClock, but for the rows that stay, each named with its margin', () => {
    const found: Record<string, string[]> = {}
    for (const top of ['src', 'server', 'cli', 'mcp']) {
      for (const name of readdirSync(`${ROOT}${top}`, { recursive: true, encoding: 'utf8' })) {
        const file = `${top}/${name.replaceAll('\\', '/')}`
        if (!/\.test\.tsx?$/.test(file) || file.includes('node_modules/') || file === 'src/testing/time.test.ts') continue
        const rows = heldByTheClock(readFileSync(`${ROOT}${file}`, 'utf8'))
        if (rows.length > 0) found[file] = rows
      }
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(ROWS_THAT_STAY).map(([file, rows]) => [file, Object.keys(rows).sort()])))
  })
})
