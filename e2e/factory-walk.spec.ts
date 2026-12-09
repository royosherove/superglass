import { expect, test } from '@playwright/test'
import { sayCounts, startWalkApp, walk, WALK_THEMES, WALK_VIEWPORT } from '../scripts/walk-factory.mjs'
import { variableValue } from '../src/api/variables.mjs'

/**
 * The walk (docs/design/ai-factory-spec.md, section 16, check 1, with check 25 at each switch of view and the
 * steps of checks 26 to 28 after it, each through all five views): the same list of steps
 * `node scripts/walk-factory.mjs` runs, here under `npm run e2e`, once in each theme.
 *
 * And the walk of the fifth view (check 1 of the chapter "What work waits for, and the view Bottleneck", its
 * T12; `node scripts/walk-bottleneck.mjs`): nine steps on "Review becomes the bottleneck" and the reference, in a
 * browser that has never run the app, once in each theme.
 *
 * A test passes when every expectation of its walk passed; what failed, and what is not in the tree yet, is in
 * the message, each with what was expected and what was seen.
 */
test.use({ viewport: WALK_VIEWPORT })
// A walk is some four hundred key presses and five runs worked out: far longer than one test of the others. It
// takes seven minutes a theme where WebGL is drawn in software and the machine is busy; twenty is the limit.
test.setTimeout(1_200_000)

// The walk is done on the app `startWalkApp` gives, as under `node scripts/walk-factory.mjs`, not on the dev
// server `npm run e2e` starts: that one reloads a page whenever a source file is saved, and a walk is one visit
// of one person, some ten minutes long, whose page must keep the app it opened with. One app for all the tests,
// so they run one after the other.
test.describe.configure({ mode: 'default' })
let app: Awaited<ReturnType<typeof startWalkApp>> | null = null
test.beforeAll(async () => {
  app = await startWalkApp()
})
test.afterAll(async () => {
  await app?.close()
})

/**
 * The two walks, by the steps `--only` names. Each is a test of its own, so each has a browser of its own: the
 * second is done "in a new browser", and one that fails does not hide what the other saw.
 */
const WALKS = [
  { title: 'the walk, by keyboard alone', steps: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'views'] },
  { title: 'the walk of Bottleneck, by keyboard alone', steps: ['bottleneck'] },
]

const steps = variableValue(process.env, 'WALK_ONLY')
// Both walks whole, unless SUPERGLASS_WALK_ONLY names steps as `--only` does (a,b · views · 27 · bottleneck), for a
// quick look at one: then one test a theme walks what it names.
const only = steps ? steps.split(',') : null
const walks = only ? [{ title: `the walk (${only.join(', ')})`, steps: only }] : WALKS

for (const theme of WALK_THEMES) {
  for (const one of walks) {
    test(`${one.title}, in the ${theme} theme`, async ({ page }, testInfo) => {
      const lines: string[] = []
      const result = await walk(page, { theme, shots: testInfo.outputPath(theme), log: (line) => lines.push(line), only: one.steps, base: app?.url })
      await testInfo.attach(`walk-${theme}.log`, { body: lines.join('\n'), contentType: 'text/plain' })
      await testInfo.attach(`walk-${theme}.json`, { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
      const open = result.rows
        .filter((row) => row.result !== 'pass')
        .map((row) => `${row.result === 'fail' ? 'FAILED' : 'NOT YET'}  ${row.step}: ${row.expectation}\n    expected: ${row.expected}\n    seen:     ${row.seen}`)
      expect(result.rows.length, 'the walk has expectations').toBeGreaterThan(0)
      expect(open, `${sayCounts(result)}\n${open.join('\n')}\n`).toEqual([])
    })
  }
}
