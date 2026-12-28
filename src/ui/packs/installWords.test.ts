import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ruleKind } from '../../extend/rule/kind'
import { viewKind } from '../../extend/view/kind'
import { ADDED_AT_ONCE, alsoAdd, INSTALL, MEMBERS, MEMBERS_IN_PACK, MEMBERS_SAY, membersOf, RULE_CHECKS_ALL, REPLACES, SAME, stoppedSays } from './installWords'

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

  it('call the lines of the views and rules of a pack by the words of the app for several of each kind', () => {
    expect(MEMBERS).toBe('Views and rules')
    expect(MEMBERS).toBe(`${viewKind.plural} and ${ruleKind.plural.toLowerCase()}`)
  })

  it('say once over those lines what they are and that an install adds none of them, by the name of the group and of the button', () => {
    expect(MEMBERS_SAY).toBe('Views and rules in this pack. Install adds none of them.')
    expect(MEMBERS_SAY).toBe(`${MEMBERS} in this pack. ${INSTALL} adds none of them.`)
  })

  it('say of the tick what it adds, with the count, and what follows', () => {
    expect([MEMBERS_IN_PACK, alsoAdd(2), ADDED_AT_ONCE, RULE_CHECKS_ALL, membersOf]).toEqual([
      'Views and rules in this pack.',
      'Also add its views and rules (2)',
      'Each is switched on at once.',
      'A rule checks every drawing of the workspace.',
      { before: 'Views and rules of ', after: ':' },
    ])
  })
})
