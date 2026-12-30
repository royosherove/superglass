import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NPM_PACKAGE } from '../../src/name.mjs'
import { checkedOf } from './checked'

/** The one object that says whether a newer version is out, made from what is known: no case here asks anybody. */

const PROJECT = path.resolve('/made-up', 'project')
const IN_A_PROJECT = path.join(PROJECT, 'node_modules', ...NPM_PACKAGE.split('/'))
const MOMENT = '2026-12-13T21:40:00.000Z'
const HOST = 'registry.example'
const KEYS = ['package', 'version', 'installed', 'check', 'state', 'latest', 'asked', 'registry', 'line', 'whatsNew']
const global = { version: '0.3.0', installed: 'global' } as const

describe('checkedOf', () => {
  it('says a newer version with the one command, and the same keys in the same order in every state of a check that is on', () => {
    const newer = checkedOf({ copy: global, latest: '0.4.0', asked: MOMENT, registry: HOST })
    expect(newer).toEqual({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest: '0.4.0', asked: MOMENT, registry: HOST, line: `npm install -g ${NPM_PACKAGE}@0.4.0`, whatsNew: [] })
    for (const latest of ['0.4.0', '0.3.0', '0.2.0', null]) expect(Object.keys(checkedOf({ copy: global, latest, asked: MOMENT, registry: HOST }))).toEqual(KEYS)
  })

  it('says current for the same version and for an older one, with the version that was named and no command', () => {
    for (const latest of ['0.3.0', '0.2.9']) expect(checkedOf({ copy: global, latest, asked: MOMENT, registry: HOST })).toMatchObject({ state: 'current', latest, asked: MOMENT, line: null })
  })

  it('says unknown where no version came, and where the two cannot be compared: no version stands in the object', () => {
    expect(checkedOf({ copy: global, latest: null, asked: MOMENT, registry: HOST })).toMatchObject({ check: 'on', state: 'unknown', latest: null, asked: MOMENT, line: null })
    expect(checkedOf({ copy: { ...global, version: 'not a version' }, latest: '0.4.0', asked: MOMENT, registry: HOST })).toMatchObject({ state: 'unknown', latest: null })
  })

  it('says the check off with its why, no state and no moment, whatever else it is handed', () => {
    const off = checkedOf({ copy: global, off: 'variable', latest: '0.4.0', asked: MOMENT, registry: HOST })
    expect(off).toEqual({ package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'off', why: 'variable', state: null, latest: null, asked: null, registry: HOST, line: null, whatsNew: [] })
  })

  it('says what is new in the releases that this copy does not have yet, up to the latest, and nothing in any other state', () => {
    const [ahead, latest, between, has] = ['0.5.0', '0.4.0', '0.3.1', '0.3.0'].map((version) => ({ version, lines: [`A line of ${version}.`] }))
    const whatsNew = [ahead, latest, between, has]
    expect(checkedOf({ copy: global, latest: '0.4.0', whatsNew, asked: MOMENT, registry: HOST }).whatsNew).toEqual([latest, between])
    for (const other of [{ latest: '0.3.0' }, { latest: null }, { latest: '0.4.0', off: 'variable' as const }]) expect(checkedOf({ copy: global, whatsNew, asked: MOMENT, registry: HOST, ...other }).whatsNew).toEqual([])
  })

  it('names the folder of a copy in a project only where it is handed the place of the copy: the command stands either way', () => {
    const local = { version: '0.3.0', installed: 'local' } as const
    const line = `npm install ${NPM_PACKAGE}@0.4.0`
    expect(checkedOf({ copy: { ...local, root: IN_A_PROJECT }, latest: '0.4.0', asked: MOMENT, registry: HOST })).toMatchObject({ line, folder: PROJECT })
    const placeless = checkedOf({ copy: local, latest: '0.4.0', asked: MOMENT, registry: HOST })
    expect(placeless.line).toBe(line)
    expect(Object.keys(placeless)).toEqual(KEYS)
  })
})
