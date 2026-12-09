import { expect, test } from '@playwright/test'
import { variableValue } from '../src/api/variables.mjs'
import { WALKED_ROWS } from '../src/stageRoom/tries/faults.ts'
import type { Finding } from '../src/stageRoom/tries/judge.ts'
import { TOLERANCE } from '../src/stageRoom/tries/judge.ts'
import type { Known } from '../src/stageRoom/tries/known.ts'
import { KNOWN_ON_MAIN } from '../src/stageRoom/tries/known.ts'
import { shownIn } from '../src/stageRoom/tries/shown.ts'
import { SCREEN_FACTORS, sizeAsked } from '../src/stageRoom/tries/sizes.ts'
import { apartFromMains, keepAsMains } from './stage-room/places.ts'
import { walk } from './stage-room/roads.ts'
import { inSightIn, inSightUnnamed, keepInSight } from './stage-room/sight.ts'

/**
 * THE TABLE OF TRIES: the gate every thing that floats on the stage
 * passes before it lands. Each of the night's faults is a row with its own road, walked with the marker of a
 * selection on, at a screen factor of 1 and of 2 (a screen of double density), every pressed shape pressed twice, and
 * read at rest for two seconds. A row is green when it is clear, or when what it finds is written in
 * `KNOWN_ON_MAIN` and is no further, in px, than main has it; a known row that is clear fails until it is taken
 * out of that list. `SUPERGLASS_ROOM_MAIN=write`, the table pointed at the base's build, writes
 * e2e/stage-room/main-places.json; every other run holds each row that is no known row
 * against it (a case's annotation "main's places" says which was done; "sent by the room" names what the room
 * sent elsewhere or hid, which is not held). SINCE THE SEAM the names of a selected shape no longer step aside
 * for the bar over it. THE FILE IS WRITTEN WHOLE, emptied first (`{}`), from main's
 * build at the first line after every landing that moves a placed thing by design.
 *
 * IT RUNS WHERE IT IS ASKED FOR: `SUPERGLASS_ROOM=short npx --no-install playwright test e2e/stage-room.spec.ts` (the
 * sizes: src/stageRoom/tries/sizes.ts; the fault rows are the one size walked today), and `-g <id>` with it runs
 * the rows in which a thing is in sight, by its id of src/stageRoom/ranks.ts: a title names what the row's cell
 * brings up and what was read in sight in it on the tree's app (./stage-room/sight.ts). In a run of the whole suite
 * its cases stand aside by name unless they are asked for: the long check before a release asks for them
 * in its pass on a graphics card and in its pass against the build, never where the screen is drawn
 * in software.
 */

const ASKED = sizeAsked(variableValue(process.env, 'ROOM')) !== null

const same = (found: Finding, known: Known): boolean => known.rule === found.rule && known.a === found.a && known.b === found.b
/** A known fault that has grown: further, in px, than main has it, by more than the tolerance. */
const grown = (found: Finding, known: Known): boolean => known.px !== undefined && found.px !== undefined && found.px > known.px + TOLERANCE

for (const factor of SCREEN_FACTORS) {
  test.describe(`the fault rows at a screen factor of ${factor}`, () => {
    test.use({ deviceScaleFactor: Number(factor) })
    test.skip(!ASKED, 'the table of tries runs by SUPERGLASS_ROOM=short until its minutes are in the suite’s passes')

    for (const fault of WALKED_ROWS) {
      // The title names the things in sight in the row: `-g <id>` runs the rows of a thing.
      const named = [...new Set([...shownIn(fault.cell), ...inSightIn(fault.name)])]
      test(`${fault.name} {${named.join(' ')}}`, async ({ page }) => {
        const walked = await walk(page, fault)
        const row = `${fault.name} [${Object.values(fault.cell).join(', ')}; ${fault.did}]`
        // What a run's report keeps of a row: what it found, and every box as it stood at rest.
        test.info().annotations.push({ type: 'found', description: JSON.stringify({ row: fault.name, factor, ...walked }) })
        const known = KNOWN_ON_MAIN.filter((entry) => entry.row === fault.name)
        // Main's places: written from the base's build (also of a row that is red there), held on every other in the rows that are no known rows.
        const at = `${fault.name} (a screen factor of ${factor})`
        // Rule 10's exception hides nothing: what it left out is a line of the row's output, in the run's log and in its report.
        if (walked.leftOut !== null) {
          test.info().annotations.push({ type: 'left out of rule 10', description: walked.leftOut })
          console.log(`${at}: ${walked.leftOut}`)
        }
        const mains = variableValue(process.env, 'ROOM_MAIN') === 'write' ? 'written' : known.length > 0 ? 'a known row: not held' : 'held'
        test.info().annotations.push({ type: "main's places", description: mains })
        if (mains === 'written') keepAsMains(at, walked.room)
        const sight = variableValue(process.env, 'ROOM_SIGHT') === 'write'
        if (sight) keepInSight(fault.name, walked.room)
        const news = walked.findings.filter((found) => !known.some((entry) => same(found, entry) && !grown(found, entry)))
        expect(news.map((found) => `rule ${found.rule}: ${found.says}${known.some((entry) => same(found, entry)) ? ' (KNOWN_ON_MAIN has it, and not so far: it has grown)' : ''}`), row).toEqual([])
        const clear = known.filter((entry) => !walked.findings.some((found) => same(found, entry)))
        expect(clear.map((entry) => `rule ${entry.rule}: ${entry.a} and ${entry.b} (${entry.why})`), `${row}: KNOWN_ON_MAIN says this and the page is clear of it: take the row out of src/stageRoom/tries/known.ts`).toEqual([])
        expect(sight ? [] : inSightUnnamed(walked.room, named), `${row}: in sight and not named by the case's title, so \`-g <id>\` would not run this row: walk it on the tree's app with SUPERGLASS_ROOM_SIGHT=write (e2e/stage-room/in-sight.json)`).toEqual([])
        if (mains !== 'held') return
        // A row that presses several shapes in turn does not hold the drawing's own words (./stage-room/places.ts says why).
        const held = apartFromMains(at, walked.room, !(fault.road.press && 'each' in fault.road.press))
        expect(held, `${row}: e2e/stage-room/main-places.json has no such row: walk it on the base's build with SUPERGLASS_ROOM_MAIN=write`).not.toBeNull()
        if (held!.sent.length > 0) test.info().annotations.push({ type: 'sent by the room', description: held!.sent.join('; ') })
        if (held!.wordsApart > 0) test.info().annotations.push({ type: 'the drawing’s words, not held', description: `${held!.wordsApart} names or icons stand apart from main’s` })
        expect(held!.apart, `${row}: not where the base's build has it (e2e/stage-room/main-places.json)`).toEqual([])
      })
    }
  })
}
