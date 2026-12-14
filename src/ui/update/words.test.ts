import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { newerSays, runSays, skipSays, whereSays } from './words'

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

  it('the cross is named by the version that it closes', () => {
    expect(skipSays('0.4.0')).toBe('Skip 0.4.0')
  })

  it('no word says that the app installs or restarts anything, or offers a later', () => {
    const ways = ['global', 'local', 'npx'] as const
    const all = [newerSays('0.4.0', '0.3.0'), ...ways.map(runSays), ...ways.map(whereSays), skipSays('0.4.0')].join(' ')
    expect(all).not.toMatch(/install|restart|later/i)
  })
})
