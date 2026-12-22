import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { importsOf } from '../testing/imports'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
/** The folders of the stand-ins of speech: the hearing seat's and the speaking seat's, the page's and the server's. */
const STAND_INS = /(^|\/)(voice\/testing|voice\/aloud\/testing)(\/|$)/
/** A test, or a stand-in itself: the stand-in agent may carry a play that a stand-in of speech brings (server/voice/testing/plays.mjs). */
const IS_A_TEST = /(\.test\.tsx?|\.d\.mts)$|(^|\/)(testing|e2e)\/|(^|\/)fake-harness\.mjs$/

describe('the stand-ins of speech', () => {
  it('are imported by tests alone: no file of the app, the server, the command line or the MCP server carries one', () => {
    const files = ['src', 'server', 'cli', 'mcp'].flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' }).map((file) => `${folder}/${file}`).filter((file) => /\.(tsx?|mjs)$/.test(file) && !IS_A_TEST.test(file)),
    )
    expect(files.length).toBeGreaterThan(500)
    const carriers = files.filter((file) => importsOf(file).some((line) => STAND_INS.test(line.from)))
    expect(carriers).toEqual([])
  })
})
