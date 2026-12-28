import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { foldersOpened, lay, seenUntil, smallFile, SVG } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { KIND_FOLDER_SAYS } from '../../server/packs'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `pack check` holds the folder "extensions" of a pack once: the count in the pack's row and the views and rules
 * under it are of one listing, and where the folder did not stay the one that was held, neither is said.
 */

const [END] = fileEndsRead('extension')
const LOOM = JSON.stringify({ name: 'Loom', hint: 'Weaves what the wheel spun', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const MEMBERS: { [name: string]: Laid } = { [`x-threads${END}`]: JSON.stringify(firings('x-threads', 'Threads')), [`x-warp-checked${END}`]: JSON.stringify(checkedFirst('x-warp-checked')) }
const AWAY: { [name: string]: Laid } = { [`x-far-one${END}`]: JSON.stringify(firings('x-far-one', 'Far one')) }
const COUNT_LINE = `  Views and rules: 1 view and 1 rule. ${NAME.command} pack install asks before it adds them.`
const NOT_STAYED_LINE = `  Left out: ${KIND_FOLDER_SAYS.moved('extensions')}`

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'weaving-check-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A pack "weaving" with one shape and one picture that says that it brings extensions, beside a place "away" with another view. */
function weaving(brings: string[] = ['shapes', 'icons', 'extensions']): string {
  made += 1
  const around = path.join(root, `case-${made}`)
  lay(path.join(around, 'away'), AWAY)
  return lay(path.join(around, 'packs', 'weaving'), { [PACK_FILE]: smallFile('Weaving', ...brings), shapes: { 'loom.json': LOOM }, icons: { 'shuttle.svg': SVG }, extensions: MEMBERS })
}

/** Runs `pack check` of a folder, with nobody at a terminal. */
async function checked(folder: string): Promise<{ code: number; out: string[] }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'check', folder], io)
  return { code, out: said.join('\n').split('\n') }
}

/** How often a folder of a kind was listed: through the folder as it is held, or under the name "extensions". The folders of shapes and of pictures are listed so too, once each. */
const listings = (listed: readonly string[]): number => listed.filter((file) => file.startsWith('/proc/self/fd/') || path.basename(file) === 'extensions').length

describe('pack check of a pack that says that it brings extensions', () => {
  it('lists the folder of extensions one time, opens it as a folder one time, and closes what it opened', async () => {
    const seen = await seenUntil(() => checked(weaving()))
    expect(seen.answer.out).toContain(COUNT_LINE)
    expect(seen.answer.out.filter((line) => line.startsWith('  View ') || line.startsWith('  Rule '))).toHaveLength(2)
    // As many listings as of the same pack where it does not say the key: its files are counted by one listing too.
    // Three of the six are of the look that counts what an install writes: the pack's folder, its shapes and its pictures, never its extensions.
    const unsaid = await seenUntil(() => checked(weaving(['shapes', 'icons'])))
    expect([listings(seen.listed), listings(unsaid.listed)]).toEqual([6, 6])
    expect(unsaid.closed).toBe(unsaid.opened.length)
    expect(foldersOpened(seen.opened).filter(({ file }) => path.basename(file) === 'extensions')).toHaveLength(1)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('a link to the views of another place laid under "extensions" between the listing and the first file: no view, no rule and no count, and one line says so', async () => {
    const folder = weaving()
    let swapped = false
    const seen = await seenUntil(
      () => checked(folder),
      (file) => {
        if (swapped || !file.endsWith(END)) return
        swapped = true
        fs.renameSync(path.join(folder, 'extensions'), path.join(folder, 'extensions-before'))
        fs.symlinkSync(path.join(folder, '..', '..', 'away'), path.join(folder, 'extensions'))
      },
    )
    const { code, out } = seen.answer
    expect(out.filter((line) => line.startsWith('  View ') || line.startsWith('  Rule '))).toEqual([])
    expect(out.filter((line) => line.startsWith('  Left out: '))).toEqual([NOT_STAYED_LINE])
    expect(out.join('\n')).not.toMatch(/x-far|Far one/)
    expect(code).toBe(EXIT.failed)
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('closes the folders of a pack with a fault and of every pack of a folder of packs', async () => {
    const faulty = await seenUntil(() => checked(weaving(['extensions'])))
    expect(faulty.answer.out.filter((line) => line.startsWith('  View ') || line.startsWith('  Rule '))).toEqual([])
    expect(foldersOpened(faulty.opened)).toHaveLength(2)
    expect(faulty.closed).toBe(faulty.opened.length)
    const several = await seenUntil(() => checked(path.dirname(weaving())))
    expect(several.answer.out).toContain(COUNT_LINE)
    expect(several.closed).toBe(several.opened.length)
  })
})
