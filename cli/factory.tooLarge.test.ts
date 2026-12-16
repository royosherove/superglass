import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LONG_NAME, LONG_NAME_SAID, tooLarge, tooLargeSentence } from '../src/testing/tooLarge'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass factory` and `superglass run` on a file of a drawing that is too large to run, whose first shape
 * has a name of 10,000 letters that reads as words of the app: run in-process, with a home of the row.
 */

let root: string
let file: string

async function superglass(args: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: () => undefined,
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  return { code: await run(args, io), out: out.join('\n') }
}

const times = (text: string, part: string): number => text.split(part).length - 1
const said = tooLargeSentence(LONG_NAME_SAID)
/** Words of the sentence that the name does not hold. */
const FIXED = 'and a run takes 100,000 at the most'

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-too-large-'))
  file = path.join(root, 'too-large.superglass.json')
  await writeFile(file, JSON.stringify(tooLarge(300, LONG_NAME)))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the command line on a drawing too large to run', () => {
  it('says the sentence first, with 48 letters of the name at the most, in factory and in run, as text and as JSON', async () => {
    const factory = await superglass(['factory', file])
    expect(factory.code).toBe(EXIT.ok)
    // The list of parts under it names each shape whole, as ever, so that the name can be handed back: the sentence is the first line.
    expect(factory.out.split('\n')[0]).toBe(said)

    const ran = await superglass(['run', file])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.startsWith(`${said}\n`)).toBe(true)
    expect(times(ran.out, FIXED)).toBe(1)
    expect(ran.out).not.toContain(LONG_NAME.slice(0, 49))

    const json = JSON.parse((await superglass(['run', file, '--json'])).out)
    expect(json.problems).toEqual([said])
    expect(json.text.startsWith(`${said}\n`)).toBe(true)
    // The shapes of the run are data: each is named whole there, as ever.
    expect(json.text).not.toContain(LONG_NAME.slice(0, 49))
  })
})
