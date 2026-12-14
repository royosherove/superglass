import { describe, expect, it } from 'vitest'
import { isNewer } from '../../src/ui/update/newer'
import { linesFor, readNews } from '../../src/ui/update/news'
import { runSays, whereSays } from '../../src/ui/update/words'
import type { Installed } from '../host/installed'
import { checkedOf } from './checked'
import { updateWay } from './line'
import { newerThan } from './version'

/**
 * The command that a server sends with a newer version, held against the commands that the page writes itself
 * (`src/ui/update/news.ts`): the page shows a command only where it is one of its own, so the two are held
 * together here. A new kind of copy, or a command written another way, turns a row of this file.
 */

/** Every way a copy came here, with the command of the page that is its own; none where no one command of npm updates it. */
const KINDS: Record<Installed, keyof ReturnType<typeof linesFor> | null> = { global: 'global', local: 'local', npx: 'npx', release: null, source: null, other: null }
const WITH_A_COMMAND = (Object.keys(KINDS) as Installed[]).filter((installed) => KINDS[installed] !== null)
const WITHOUT = (Object.keys(KINDS) as Installed[]).filter((installed) => KINDS[installed] === null)

/** A copy as npm lays it into a project. */
const ROOT = '/home/me/project/node_modules/@a-scope/an-app'
/** Newer versions than the 0.3.0 that runs. */
const LATEST = ['0.3.1', '0.4.0', '1.0.0', '10.20.30', '0.4.0+build.5']

/** What the page is sent: the answer as a server makes it, through JSON. */
const sent = (installed: Installed, latest: string, version = '0.3.0'): unknown => JSON.parse(JSON.stringify(checkedOf({ copy: { version, installed }, latest, asked: '2026-12-13T21:40:00.000Z', registry: 'a.registry' })))

describe('the command of a newer version, as the server sends it and as the page writes it', () => {
  it.each(WITH_A_COMMAND)('a copy that is %s: the command that the server sends is the page’s own, letter for letter, and is news', (installed) => {
    for (const latest of LATEST) {
      const line = updateWay({ installed, version: latest, root: ROOT }).line
      expect(line).toBe(linesFor(latest)[KINDS[installed]!])
      expect(readNews(sent(installed, latest))).toEqual({ latest, version: '0.3.0', line, way: KINDS[installed] })
    }
  })

  it('the words over the command are the command line’s own where it names no folder: for a copy for every folder and for one that npx fetched', () => {
    expect(runSays('global')).toBe(updateWay({ installed: 'global', version: '0.4.0', root: ROOT }).says)
    expect(runSays('npx')).toBe(updateWay({ installed: 'npx', version: '0.4.0', root: ROOT }).says)
    expect([whereSays('global'), whereSays('npx')]).toEqual([null, null])
  })

  it('for a copy in one project the command line names the folder to run the command in; the page is sent no folder and says in a line of its own that it is the project’s', () => {
    const way = updateWay({ installed: 'local', version: '0.4.0', root: ROOT })
    expect(way.says).toBe('To update, run this in "/home/me/project":')
    expect(sent('local', '0.4.0')).not.toHaveProperty('folder')
    expect(runSays('local')).toBe('To update, run:')
    expect(whereSays('local')).toBe('Run it in the project folder that has Superglass.')
  })

  it('a pre-release that is newer for a copy that runs a pre-release is news too', () => {
    expect(readNews(sent('global', '1.0.0-rc.2', '1.0.0-rc.1'))).toEqual({ latest: '1.0.0-rc.2', version: '1.0.0-rc.1', line: linesFor('1.0.0-rc.2').global, way: 'global' })
  })

  it.each(WITHOUT)('a copy that is %s: what the server sends with a newer version is no news to the page', (installed) => {
    for (const latest of LATEST) {
      expect(sent(installed, latest)).toMatchObject({ state: 'newer', latest })
      expect(readNews(sent(installed, latest))).toBeNull()
    }
  })

  it('the page writes three commands and the server no fourth: every command that a server sends with a newer version is one of the three or is not taken', () => {
    const written = new Set(LATEST.flatMap((latest) => Object.values(linesFor(latest))))
    const lines = (Object.keys(KINDS) as Installed[]).flatMap((installed) => LATEST.map((latest) => updateWay({ installed, version: latest, root: ROOT }).line))
    const others = [...new Set(lines.filter((line) => line !== null && !written.has(line)))]
    expect(others).toEqual(['git pull && npm install && npm run build'])
    expect(written.size).toBe(3 * LATEST.length)
  })
})

/** Versions, and texts that are none, each held against each. */
const TABLE = [
  '0.0.0', '0.0.1', '0.3.0', '0.3.1', '0.3.9', '0.3.10', '0.4.0', '0.10.0', '1.0.0', '1.0.1', '2.0.0', '10.20.30', '9007199254740991.0.0', '9007199254740992.0.0',
  '1.0.0-0', '1.0.0-1', '1.0.0-2', '1.0.0-10', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0-rc.1.1', '1.0.0--', '1.0.0--help', '1.0.0-x-y', '1.0.1-rc.1', '2.0.0-rc.1',
  '1.0.0+build', '1.0.0+build.5', '1.0.0-rc.1+build', '1.0.1+b',
  '', 'latest', 'v1.0.0', '1.0', '1.0.0.0', '01.0.0', '1.00.0', '1.0.0-', '1.0.0-01', '1.0.0-a..b', '1.0.0+', '1.0.0 ', ' 1.0.0', '1.0.0-a b', '1.0.0-a;b', '1.0.0_1', `1.0.0-${'a'.repeat(58)}`, `1.0.0-${'a'.repeat(59)}`,
]

describe('which version is newer, as the command line reckons it and as the page does', () => {
  it('the page calls a version newer exactly where the command line does: every pair of a table of versions, and of texts that are none', () => {
    const apart: string[] = []
    let newer = 0
    for (const latest of TABLE) {
      for (const installed of TABLE) {
        const here = newerThan({ installed, latest }) === 'newer'
        if (here) newer++
        if (isNewer(latest, installed) !== here) apart.push(`${latest} for ${installed}`)
      }
    }
    expect(apart).toEqual([])
    expect(newer).toBeGreaterThan(300)
  })

  it.each([4, null, undefined, ['1.0.0'], { toString: () => '1.0.0' }])('what is no text is no version to either: %s', (said) => {
    expect(isNewer(said, '0.3.0')).toBe(false)
    expect(isNewer('9.9.9', said)).toBe(false)
    expect(newerThan({ installed: '0.3.0', latest: said as string })).toBe('unknown')
    expect(newerThan({ installed: said as string, latest: '9.9.9' })).toBe('unknown')
  })
})
