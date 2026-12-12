import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** The packs of extra shapes (examples/extra-shapes), each as `pack check` reads its folder: a new folder is held with no new line. */

const ROOT = path.resolve(__dirname, '../../examples/extra-shapes')
const PACKS = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

async function check(folder: string, ...options: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: ROOT, home: ROOT }
  const code = await run(['pack', 'check', folder, ...options], io)
  return { code, out: out.join('\n') }
}

describe('pack check on the packs of extra shapes', () => {
  it('finds a pack to check', () => {
    expect(PACKS.length).toBeGreaterThan(0)
  })

  it.each(PACKS)('takes the pack "%s" with nothing left out', async (pack) => {
    const { code, out } = await check(pack)
    expect(out.split('\n').at(-1)).toBe(`${NAME.display} takes this pack.`)
    expect(out).not.toMatch(/Left out:|Fault:/)
    expect(code).toBe(EXIT.ok)
  })

  it.each(PACKS)('the README.md of the pack "%s" is what pack check --page prints', async (pack) => {
    const { code, out } = await check(pack, '--page')
    // A file ends with a line break; on a terminal it comes after the last line that is printed.
    expect(readFileSync(path.join(ROOT, pack, 'README.md'), 'utf8')).toBe(`${out}\n`)
    expect(code).toBe(EXIT.ok)
  })

  it('the last line that step 5 of the README names is the last line of pack check on the starter', async () => {
    const named = /^5\. .*the last line is\s+`([^`]+)`/m.exec(readFileSync(path.join(ROOT, 'README.md'), 'utf8'))?.[1]
    const { out } = await check('starter')
    expect(named).toBe(out.split('\n').at(-1))
  })
})
