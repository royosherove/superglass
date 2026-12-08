import { afterEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { listed } from './testkit'

/*
 * WHAT A PERSON ASKS FOR, TYPED WHOLE (`askedWhole` of ./order.ts, the table `ALSO_ASKED` of ./alsoSaid.ts): the
 * rule on made-up commands and a table of the test's own, so that it holds whatever the app's table says. The
 * app's wordings on the real registry: ./firstRows.test.ts.
 */

vi.mock('./alsoSaid', () => ({
  ALSO_SAID: {},
  ALSO_ASKED: { 'help.tutorials': ['get help'], 'file.open': ['open a file'], 'arrange.alignLeft': ['align shapes'], 'arrange.alignRight': ['align shapes'] },
  ASKED_IN_BASIC_TOO: ['open a file'],
  ASKED_WHILE_TICKED: { 'made.mic': ['mute', 'stop it'] },
  A_DEBUGGERS_WORDS: [],
}))

const run = () => {}
const command = (id: string, title: string, more: Partial<CommandDef> = {}): CommandDef => ({ id, title, group: 'Help', run, ...more })

/** The rows the list gives for what was typed, best first: the id, and what the row says after “also:”. */
function found(defs: readonly CommandDef[], typed: string): string[] {
  return listed(splitDefs(defs), typed).map((row) => `${row.command.id}${row.enabled ? '' : ' (greyed)'}${row.also ? ` (also: ${row.also})` : ''}`)
}

afterEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

describe('what a person asks for, typed whole', () => {
  // The switch is found by the letters of “get” scattered through its title and by its keyword “help”, as on the page.
  const help = [command('help.singleKeys', 'Use single-key shortcuts', { keywords: 'help' }), command('help.tutorials', 'Tutorials')]

  it('finds its command first, as the title typed whole would, and the row says the wording', () => {
    // The switch, found by scattered letters, gives way as scattered letters do to a real match.
    expect(found(help, 'get help')).toEqual(['help.tutorials (also: get help)'])
  })

  it('reads capitals and blanks as the list does', () => {
    expect(found(help, '  Get   HELP ')[0]).toBe('help.tutorials (also: get help)')
  })

  it('counts for no typing but itself: no beginning of it, no word of it and nothing after it lists the command', () => {
    for (const typed of ['g', 'get', 'get h', 'get hel', 'help', 'get help now', 'get helps']) expect(found(help, typed), typed).not.toContain('help.tutorials (also: get help)')
    expect(found(help, 'get hel')).toEqual(['help.singleKeys'])
  })

  it('is the rest of a question: the opening words and the end marks are passed over first', () => {
    expect(found(help, 'How do I get help?')[0]).toBe('help.tutorials (also: get help)')
  })

  it('counts for nothing in Basic', () => {
    useUI.setState({ appMode: 'basic' })
    expect(found(help, 'get help')).toEqual(['help.singleKeys'])
  })

  it('counts in Basic too where the table of such wordings names it, and for no other wording', () => {
    useUI.setState({ appMode: 'basic' })
    const files = [command('run.open', 'Open a recorded run…', { keywords: 'file' }), command('file.open', 'Open diagram', { group: 'File' })]
    expect(found(files, 'open a file')).toEqual(['file.open (also: open a file)', 'run.open'])
    // One letter short the wording counts for nothing: the list is what the words find (“Open diagram” by its group, File).
    expect(found(files, 'open a fil')).toEqual(['run.open', 'file.open'])
  })

  it('leads greyed where its command cannot run, and says why as every greyed row does: Enter does nothing', () => {
    const aligns = [command('arrange.alignLeft', 'Align left', { enabled: () => false }), command('insert.concept.aws-billing-conductor', 'AWS Billing Conductor')]
    expect(found(aligns, 'align shapes')[0]).toBe('arrange.alignLeft (greyed) (also: align shapes)')
  })

  it('may be shared by several commands: they lead in the registry’s order', () => {
    const aligns = [command('arrange.alignRight', 'Align right'), command('arrange.alignLeft', 'Align left')]
    expect(found(aligns, 'align shapes')).toEqual(['arrange.alignRight (also: align shapes)', 'arrange.alignLeft (also: align shapes)'])
  })

  it('gives way, in another view, to a command of that view that holds the words whole, and stands right under it', () => {
    const files = [command('run.open', 'Open a recorded run…', { group: 'Factory', keywords: 'file' }), command('file.open', 'Open diagram', { group: 'File' })]
    expect(found(files, 'open a file')).toEqual(['file.open (also: open a file)', 'run.open'])
    useUI.setState({ factoryView: 'simulate' })
    expect(found(files, 'open a file')).toEqual(['run.open', 'file.open (also: open a file)'])
  })
})

describe('a wording that counts only while its command is ticked (`ASKED_WHILE_TICKED`)', () => {
  const mic = (ticked: boolean, more: Partial<CommandDef> = {}) => command('made.mic', 'Talk', { checked: () => ticked, ...more })
  const bells = command('made.bells', 'Mute the bells')

  it('ticked: the wording, typed whole, finds the command as its title typed whole would, and the row says the wording', () => {
    expect(found([bells, mic(true)], 'mute')).toEqual(['made.mic (also: mute)', 'made.bells'])
    expect(found([bells, mic(true)], 'stop it')).toEqual(['made.mic (also: stop it)'])
  })

  it('not ticked: the wording finds nothing of the command, so that Enter cannot turn on what a person asked to turn off', () => {
    expect(found([bells, mic(false)], 'mute')).toEqual(['made.bells'])
    expect(found([bells, mic(false)], 'stop it')).toEqual([])
    expect(found([bells, command('made.mic', 'Talk')], 'mute'), 'a command that is never ticked').toEqual(['made.bells'])
  })

  it('counts for the typing whole and for nothing else, as every wording', () => {
    expect(found([mic(true)], 'mut')).toEqual([])
    expect(found([mic(true)], 'stop')).toEqual([])
    expect(found([mic(true)], 'mute it')).toEqual([])
  })

  it('ticked and greyed: the command is found greyed and says the wording', () => {
    expect(found([mic(true, { enabled: () => false })], 'mute')).toEqual(['made.mic (greyed) (also: mute)'])
  })

  it('counts in Basic only where the table of such wordings names it', () => {
    useUI.setState({ appMode: 'basic' })
    expect(found([bells, mic(true)], 'mute')).toEqual(['made.bells'])
  })
})
