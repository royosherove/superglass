import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NPM_PACKAGE } from '../../src/name.mjs'
import type { Installed } from '../host/installed'
import { updateWay } from './line'

/** Where a copy lies that npm laid into the project /home/ada/shop, and where a clone lies. */
const IN_A_PROJECT = path.join(path.sep, 'home', 'ada', 'shop', 'node_modules', ...NPM_PACKAGE.split('/'))
const PROJECT = path.join(path.sep, 'home', 'ada', 'shop')
const CLONE = path.join(path.sep, 'home', 'ada', 'superglass')

/** Every way a copy came here, with where such a copy lies. */
const KINDS: ReadonlyArray<[Installed, string]> = [
  ['global', path.join(path.sep, 'usr', 'lib', 'node_modules', ...NPM_PACKAGE.split('/'))],
  ['local', IN_A_PROJECT],
  ['npx', path.join(path.sep, 'home', 'ada', '.npm', '_npx', 'abc', 'node_modules', ...NPM_PACKAGE.split('/'))],
  ['source', CLONE],
  ['release', path.join(path.sep, 'opt', 'superglass')],
  ['other', path.join(path.sep, 'opt', 'somewhere')],
]

const way = (installed: Installed) => updateWay({ installed, version: '0.4.0', root: KINDS.find(([kind]) => kind === installed)![1] })

describe('updateWay: the one command that updates a copy', () => {
  it('installs the exact version for every folder where the copy is a global one', () => {
    expect(way('global')).toEqual({ says: 'To update, run:', line: `npm install -g ${NPM_PACKAGE}@0.4.0` })
  })

  it('installs the exact version in the project of a copy that lies in one, and names that folder: the one that holds node_modules', () => {
    expect(way('local')).toEqual({ says: `To update, run this in "${PROJECT}":`, line: `npm install ${NPM_PACKAGE}@0.4.0`, folder: PROJECT })
  })

  it('runs the exact version through npx for a copy that npx fetched', () => {
    expect(way('npx')).toEqual({ says: 'To use it, run:', line: `npx ${NPM_PACKAGE}@0.4.0 start` })
  })

  it('pulls and builds a clone in its own folder, as one line', () => {
    expect(way('source')).toEqual({ says: `To update, run this in "${CLONE}":`, line: 'git pull && npm install && npm run build', folder: CLONE })
  })

  it('gives one sentence and no command for a release archive and for a copy of another tool', () => {
    expect(way('release')).toEqual({ says: 'To update this copy, unpack the release archive of 0.4.0 in its place.', line: null })
    expect(way('other')).toEqual({ says: 'To update this copy, use the tool that installed it.', line: null })
  })

  it('names the package by its whole name and the exact version in every line of npm and npx: no bare name, no tag, no range', () => {
    const lines = KINDS.map(([installed]) => way(installed).line).filter((line) => line !== null && /^(npm|npx) /.test(line))
    expect(lines).toHaveLength(3)
    for (const line of lines) {
      expect(line).toContain(` ${NPM_PACKAGE}@0.4.0`)
      expect(line).not.toMatch(/latest|[\^~<>*]/)
    }
  })

  it('gives every command as one line that asks for no more rights', () => {
    for (const [installed] of KINDS) expect(way(installed).line ?? '').not.toMatch(/\n|sudo/)
  })

  it('names a folder only where the command works in that folder alone', () => {
    expect(KINDS.filter(([installed]) => way(installed).folder !== undefined).map(([installed]) => installed)).toEqual(['local', 'source'])
  })
})
