import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { workspaceFolder } from '../../mcp/backend'
import { variableNames } from '../../src/api/variables.mjs'
import { TECH } from '../../src/name.mjs'
import { homeWorkspace, otherHomes, ownFolder, startWorkspace } from './place'

const HOME = path.resolve('/home/ada')
const CWD = path.resolve('/work/project')
/** The folder in that home as it is written today, and under the word before today's: both are the declaration's. */
const WRITTEN = path.join(HOME, TECH.homeFolder.written)
const [TODAYS, EARLIER] = TECH.homeFolder.read.map((folder) => path.join(HOME, folder))
/** A disk that holds these folders and no other. */
const holding = (...folders: string[]) => (folder: string) => folders.includes(folder)

describe('the workspace of "superglass start"', () => {
  it('is one folder in the person’s home, whichever folder the command was run in', () => {
    expect(startWorkspace({ env: {}, cwd: CWD, home: HOME })).toBe(WRITTEN)
    expect(startWorkspace({ env: {}, cwd: path.resolve('/elsewhere'), home: HOME })).toBe(WRITTEN)
  })

  it('is SUPERGLASS_DIR where that is set, and --dir before both', () => {
    const env = { SUPERGLASS_DIR: '~/drawings' }
    expect(startWorkspace({ env, cwd: CWD, home: HOME })).toBe(path.join(HOME, 'drawings'))
    expect(startWorkspace({ dir: './diagrams', env, cwd: CWD, home: HOME })).toBe(path.join(CWD, 'diagrams'))
    expect(startWorkspace({ dir: '/srv/factory', env, cwd: CWD, home: HOME })).toBe(path.resolve('/srv/factory'))
  })

  it('takes an empty SUPERGLASS_DIR as none', () => {
    expect(startWorkspace({ env: { SUPERGLASS_DIR: '' }, cwd: CWD, home: HOME })).toBe(WRITTEN)
  })

  it('is the folder that the variable names under today’s word where both names are set, and takes that one, set to nothing, as none', () => {
    const [todays, earlier] = variableNames('DIR')
    expect(startWorkspace({ env: { [todays]: '~/of-today', [earlier]: '~/of-before' }, cwd: CWD, home: HOME })).toBe(path.join(HOME, 'of-today'))
    expect(startWorkspace({ env: { [todays]: '', [earlier]: '~/of-before' }, cwd: CWD, home: HOME })).toBe(WRITTEN)
  })

  it('is the folder the MCP server falls back to where it cannot write beside itself', () => {
    // The file system's root has no folder above it, so the MCP server takes its fallback there.
    const root = path.parse(CWD).root
    expect(workspaceFolder({ env: {}, cwd: root, home: HOME })).toBe(startWorkspace({ env: {}, cwd: root, home: HOME }))
  })
})

describe('the folder in a person’s home', () => {
  it('is the folder of today’s word where neither is there', () => {
    expect(homeWorkspace(HOME, holding())).toBe(TODAYS)
    expect(TODAYS).toBe(WRITTEN)
  })

  it('is the earlier folder where it is there and the new one is not', () => {
    expect(homeWorkspace(HOME, holding(EARLIER))).toBe(EARLIER)
  })

  it('is the new folder where both are there', () => {
    expect(homeWorkspace(HOME, holding(EARLIER, TODAYS))).toBe(TODAYS)
  })

  it('names the other folders that are there', () => {
    expect(otherHomes(HOME, holding(EARLIER, TODAYS))).toEqual([EARLIER])
    expect([holding(), holding(TODAYS), holding(EARLIER)].map((isThere) => otherHomes(HOME, isThere))).toEqual([[], [], []])
  })
})

describe('the folder of a person’s diagrams of today', () => {
  it('is ./diagrams of the folder the command was run in, as "superglass serve" has it', () => {
    expect(ownFolder(CWD)).toBe(path.join(CWD, 'diagrams'))
  })
})
