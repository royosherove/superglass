import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lay } from '../../server/packInstall/testing/laid'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { checkedFirst, firings, IN_WORKSPACE_FIRST, NOT_ADDED_FIRST, NOTHING_KEPT, RULE_ALSO, RULE_SAYS, VIEW_SAYS } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { markWritten } from '../../src/model/formatMarks'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `pack install` as the first thing that a process does: the list before its question names the views and rules
 * of a pack as a check does, each with what the workspace keeps under its id. No command before it has registered a kind in this file.
 */

const [END] = fileEndsRead('extension')
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pottery-install-members-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe(`${NAME.command} pack install of a pack that says that it brings extensions`, () => {
  it('names each view and rule in the list before its question, in the lines of a check', async () => {
    const from = lay(path.join(root, 'from', 'pottery'), {
      [PACK_FILE]: JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Pottery', brings: { shapes: { contract: 1 }, extensions: { contract: 1 } } }),
      shapes: { 'kiln.json': KILN },
      extensions: { [`x-firings${END}`]: JSON.stringify(firings()), [`x-checked-first${END}`]: JSON.stringify(checkedFirst()) },
    })
    const workspace = path.join(root, 'ws')
    fs.mkdirSync(workspace)
    const said: string[] = []
    const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
    const code = await run(['pack', 'install', from, '--dir', workspace, '--dry-run'], io)
    expect(said.join('\n').split('\n').filter((line) => line.includes('x-'))).toEqual([`  Rule "Checked first" (x-checked-first): ${NOT_ADDED_FIRST} ${RULE_SAYS} ${RULE_ALSO} ${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`, `  View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS} ${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`])
    expect(code).toBe(EXIT.ok)
  })
})
