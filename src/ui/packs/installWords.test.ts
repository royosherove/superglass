import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INSTALL, LOOK, REPLACES, SAME, stoppedSays } from './installWords'

/** The dialog says two things that the command says too. The page cannot read the command, so these rows hold the two together from the command's own text. */
describe('the words of the dialog that installs packs', () => {
  const command = readFileSync('cli/commands/pack.ts', 'utf8')

  it('say of a pack that is installed already what the command says of it', () => {
    expect(command).toContain(`same: '${SAME}'`)
  })

  it('say of a pack that would replace one what the command says, around the name of the pack that stands', () => {
    expect(command).toContain('replaces: (stands: string): string => `Replaces the pack ${describe(stands)} in ${PACKS_FOLDER}/. That one is moved to ${PACKS_FOLDER}/.removed.`')
    expect(readFileSync('server/packs.ts', 'utf8')).toContain("export const PACKS_FOLDER = 'packs'")
    expect(REPLACES).toEqual({ before: 'Replaces the pack ', after: ' in packs/. That one is moved to packs/.removed.' })
  })

  it('name the two buttons that the changelog tells a person to press, in their order: Look, then Install', () => {
    const row = readFileSync('docs/changelog.md', 'utf8').split('\n- ').find((one) => one.startsWith('Install packs from GitHub in the app'))
    expect(row?.replace(/\s+/g, ' ')).toContain(`Paste the address of a folder of packs, press ${LOOK}, tick the packs you want in the list and press ${INSTALL}.`)
  })

  it('say of an install that stopped how many packs were installed and how many were not, in one sentence', () => {
    expect([stoppedSays(1, 2), stoppedSays(2, 1), stoppedSays(1, 1), stoppedSays(0, 2), stoppedSays(0, 1)]).toEqual([
      'The install stopped: 1 pack was installed and 2 were not.',
      'The install stopped: 2 packs were installed and 1 was not.',
      'The install stopped: 1 pack was installed and 1 was not.',
      'The install stopped: none of the 2 packs was installed.',
      'The install stopped: the pack was not installed.',
    ])
    // An answer that names no pack that was not installed: the route never gives one.
    expect([stoppedSays(2, 0), stoppedSays(0, 0)]).toEqual(['The install stopped: 2 packs were installed.', 'The install stopped.'])
  })
})
