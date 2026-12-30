import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { NAME } from '../../name.mjs'
import { beforeSays, changelogAt, changelogSays, moreSays, newerSays, runSays, skipSays, whereSays } from './words'

describe('the words of the card of a newer version', () => {
  it('the first line says what is out and what the person has, by the name of the app', () => {
    expect(newerSays('0.4.0', '0.3.0')).toBe(`A newer ${NAME.display} is out: 0.4.0. You have 0.3.0.`)
  })

  it('the line over the command follows the command: a copy that npm laid is updated, one that npx fetched is used', () => {
    expect([runSays('global'), runSays('local'), runSays('npx')]).toEqual(['To update, run:', 'To update, run:', 'To use it, run:'])
  })

  it('for a copy that npm laid into one project a line under the command says where to run it; the other two have no such line', () => {
    expect(whereSays('local')).toBe(`Run it in the project folder that has ${NAME.display}.`)
    expect([whereSays('global'), whereSays('npx')]).toEqual([null, null])
  })

  it('before a press it is said what is kept and what stops, and in a project what npm changes: two sentences at the most', () => {
    expect(['global', 'local'].map((way) => beforeSays(way as 'global').length)).toEqual([1, 2])
    expect(beforeSays('local')[1]).toMatch(/package\.json and the lock file/)
  })

  it('the cross is named by the version that it closes', () => {
    expect(skipSays('0.4.0')).toBe('Skip 0.4.0')
  })

  it('the button says how many lines more there are, and once they stand there that it shows less', () => {
    expect([moreSays(5, false), moreSays(1, false), moreSays(5, true)]).toEqual(['Show 5 more', 'Show 1 more', 'Show less'])
  })

  it('the changelog is that of the very release, in the repository that package.json names, at the heading of the version as GitHub writes it', () => {
    const { repository } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { repository: { url: string } }
    const page = repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
    expect(page).toMatch(/^https:\/\/github\.com\//)
    expect(changelogSays('0.4.0')).toBe('Changelog of 0.4.0')
    expect(changelogAt('0.4.0')).toBe(`${page}/blob/v0.4.0/docs/changelog.md#040`)
    expect(changelogAt('1.0.0-RC.1')).toBe(`${page}/blob/v1.0.0-RC.1/docs/changelog.md#100-rc1`)
    expect(changelogAt('1.0.0+b.5')).toBe(`${page}/blob/v1.0.0%2Bb.5/docs/changelog.md#100b5`)
  })

  it('where the line is to be typed, no word says that the app installs or restarts anything, or offers a later', () => {
    const ways = ['global', 'local', 'npx'] as const
    const all = [newerSays('0.4.0', '0.3.0'), ...ways.map(runSays), ...ways.map(whereSays), skipSays('0.4.0'), changelogSays('0.4.0'), moreSays(5, false), moreSays(5, true)].join(' ')
    expect(all).not.toMatch(/install|restart|later/i)
  })
})
