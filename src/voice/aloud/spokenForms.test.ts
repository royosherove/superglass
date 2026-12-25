import { describe, expect, it } from 'vitest'
import { FORMS_ASKED, holdsKnownForm } from './spokenForms'
import { TOLD_KINDS, madeUp } from './testing/kindsByWays'

/** The kinds of the table that a form of this file names, by their order there. */
const WITH_A_HEAD = [
  'a live key of a payment service',
  'a key of Google',
  'a signed web token',
  'a token of npm',
  'a token of GitLab',
  'a key of SendGrid',
  'a key of Twilio',
  'a token of Hugging Face',
  'a key in a storage address',
  'the address of a hook',
  'a password handed to a command',
  'a second live key of a payment service',
  'an access key id of a role',
  'an access key id of a third head',
  'a key of Bedrock',
  'a second key of Bedrock',
]

describe('a key or a token with a fixed head in a line that is read aloud', () => {
  const told = TOLD_KINDS.filter((one) => WITH_A_HEAD.includes(one.kind))

  it.each(told.map((one) => [one.kind, one.said] as const))('is found: %s', (_kind, said) => {
    expect(holdsKnownForm(said)).toBe(true)
    expect(holdsKnownForm(`I found ${said} in the old notes.`)).toBe(true)
  })

  it('has sixteen such kinds, for fourteen forms', () => {
    expect([told.length, FORMS_ASKED]).toEqual([16, 14])
  })

  it('finds a password joined to the letter of its command, and in quotation marks', () => {
    const word = madeUp(12, 60)
    expect(holdsKnownForm(`sshpass -p${word} ssh build.example.com`)).toBe(true)
    expect(holdsKnownForm(`sshpass -p "${word}" ssh build.example.com`)).toBe(true)
  })

  it.each([
    'Add a gate after the builder.',
    `The name ${'sk_'}${'live_'}${madeUp(10, 61)} is too short for a key.`,
    `Call ${'h'}${'f_'}hub_download to fetch the model.`,
    `The package ${'np'}${'m_'}${madeUp(20, 62)} is not on the list.`,
    'The part SKU1234 is out of stock.',
    'sshpass -p "$BUILD_PASS" ssh build.example.com',
    'sshpass -p $BUILD_PASS ssh build.example.com',
    'sshpass -f /srv/keys/build.pass ssh build.example.com',
    `The role ${'ARO'}${'A'} has ${madeUp(6, 63)} in its name.`,
    'A token of three parts begins with eyJ, a dot follows each part.',
    'Post it to the hook of the team, hooks.example.com/services/build.',
    'AccountKey= is the name of the setting; its value is in the vault.',
  ])('is not found in a line with no key: %s', (line) => {
    expect(holdsKnownForm(line)).toBe(false)
  })

  it('hands each form a line once, whatever the line holds: the signs handed grow with the length alone', () => {
    const handed = (line: string): number => {
      const walked = { signs: 0 }
      holdsKnownForm(line, walked)
      return walked.signs
    }
    const heads = `${'ey'}J${'sk_'}live_${'np'}m_`.repeat(100).slice(0, 1000)
    expect(heads).toHaveLength(1000)
    expect(handed(heads)).toBe(1000 * FORMS_ASKED)
    expect(handed(heads + heads)).toBe(2 * handed(heads))
  })
})
