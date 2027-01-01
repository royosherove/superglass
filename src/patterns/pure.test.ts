import { describe, expect, it } from 'vitest'
import { loadedWith, sourcesOf } from '../testing/imports'
import { WINDOW_PACKAGES } from '../testing/windowPackages'

/**
 * A pattern is made in a browser, on the server, by the command line and by the MCP server alike, so nothing of
 * the window may come along with this folder: no store, no React, no three.js, no file of the interface but the
 * pure ones the document's check, the engine and Simulate's pure half are known to read (`src/layering.test.ts`
 * names them as crossings of `src/api`, `src/factory/engine`, `src/factory/simulate` and `src/factory/story`;
 * `fontMetrics.ts` is the table of widths behind `textFit.ts`; `plateLayout.ts` lays words on a plate by counts and
 * reads `src/model` alone: the room of a caption is asked of it).
 */

/** The window's files that are pure and come along with the check, with the scorecard's verdict and with the room of a caption. */
const KNOWN_PURE = [/^src\/scene\/factory\/plateLayout\.ts$/, /^src\/scene\/names\/(nameRules|textsAndNotes)\.ts$/, /^src\/scene\/noteDoc\/noteDoc(Cut|Rows)\.ts$/, /^src\/scene\/nodes\/(fontMetrics|labelLayout|labelText|textFit)\.ts$/, /^src\/scene\/sankey\/labelPlace\.ts$/, /^src\/sim\/(eventQueue|rng)\.ts$/, /^src\/ui\/factory\/simulate\/model\//]

/** How a file of the window begins, as the table of `src/layering.test.ts` has it. */
const WINDOW = ['src/ui/', 'src/scene/', 'src/commands/', 'src/store/', 'src/remote/', 'src/export/', 'src/persistence/', 'src/app/', 'src/sim/', 'src/App.tsx', 'src/main.tsx', 'server/', 'cli/', 'mcp/']

describe('what comes along with src/patterns', () => {
  const loaded = sourcesOf('src/patterns').map(loadedWith)

  it('is no package that draws the window or keeps a store', () => {
    const packages = [...new Set(loaded.flatMap((one) => [...one.packages.keys()]))]
    expect(packages.filter((name) => WINDOW_PACKAGES.some((begins) => name.startsWith(begins)))).toEqual([])
  })

  it('is no file of the window but the pure ones the check and the verdict read', () => {
    const files = [...new Set(loaded.flatMap((one) => one.files))]
    expect(files.filter((file) => WINDOW.some((begins) => file.startsWith(begins)) && !KNOWN_PURE.some((pure) => pure.test(file)))).toEqual([])
  })
})
