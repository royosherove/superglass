import { readdirSync } from 'node:fs'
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

async function check(folder: string): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: ROOT, home: ROOT }
  const code = await run(['pack', 'check', folder], io)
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
})
