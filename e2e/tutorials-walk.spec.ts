import { expect, test } from '@playwright/test'
import { sayCounts, startTutorialsApp, TUTORIALS_THEMES, walkTutorials } from '../scripts/walk-tutorials.mjs'
import { variableValue } from '../src/api/variables.mjs'

/**
 * The walk of the tutorials: every task of every tutorial in the list, carried out by real keys as the card says
 * them, and the steps that hold that a tutorial costs nobody their work: the same script
 * `node scripts/walk-tutorials.mjs` runs, here under `npm run e2e`, once in each theme.
 *
 * The script reads the table of tasks from the running app, so a tutorial that joins the list is walked with no
 * line here. A test passes when every expectation of its walk passed and the walk carried out as many tutorials
 * and tasks as the list holds; what failed is in the message, each by its name (`<tutorial>/<task>`, or a step),
 * with what was expected and what was seen.
 */
// Some fifty pages a theme and every key of every task: with nine tutorials in the list five and a half to six
// minutes on a graphics card and seven and a half to eight where WebGL is drawn in software, on a machine busy
// with other work; with eleven, seven and a half minutes a theme on a graphics card beside a long check. It grows with the list, by about a quarter of a minute a tutorial. Drawn in software beside
// four other browsers the dark theme took nine minutes and forty seconds; twenty is the limit, as for the walk
// of AI factory (`e2e/factory-walk.spec.ts`), so that a busy machine does not turn a walk that passes red.
test.setTimeout(1_200_000)

// The walk is done on the app `startTutorialsApp` gives, not on the dev server `npm run e2e` starts: that one
// reloads a page whenever a source file is saved, and a tutorial is one visit of one person whose page must keep
// the app it opened with. One app for both tests, so they run one after the other.
test.describe.configure({ mode: 'default' })
let app: Awaited<ReturnType<typeof startTutorialsApp>> | null = null
test.beforeAll(async () => {
  app = await startTutorialsApp()
})
test.afterAll(async () => {
  await app?.close()
})

const steps = variableValue(process.env, 'TUTORIALS_ONLY')
// Everything, unless SUPERGLASS_TUTORIALS_ONLY names tutorials and steps as `--only` does, for a quick look at one.
const only = steps ? steps.split(',') : null

for (const theme of TUTORIALS_THEMES) {
  // The walk opens private browsers of its own in the test's browser: one a tutorial, and one a step.
  test(`every tutorial can be done by keyboard alone, and costs nobody their work, in the ${theme} theme`, async ({ browser }, testInfo) => {
    const lines: string[] = []
    const result = await walkTutorials(browser, { base: app?.url, theme, shots: testInfo.outputPath(theme), log: (line) => lines.push(line), only })
    await testInfo.attach(`tutorials-${theme}.log`, { body: lines.join('\n'), contentType: 'text/plain' })
    await testInfo.attach(`tutorials-${theme}.json`, { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
    const failed = [
      ...result.rows.filter((row) => row.result === 'fail').map((row) => `FAILED  ${row.name}: ${row.expectation}\n    expected: ${row.expected}\n    seen:     ${row.seen}`),
      ...result.unknown.map((word) => `${word}: no tutorial of the list and no step has this name (SUPERGLASS_TUTORIALS_ONLY)`),
    ]
    expect(result.ok, `${sayCounts(result)}\n${failed.join('\n')}\n`).toBe(true)
    // A tutorial cannot leave the list, or stop short, unseen: what was walked is what the list holds.
    if (!only) expect(result.walked, sayCounts(result)).toEqual(result.listed)
  })
}
