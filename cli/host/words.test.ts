import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { NAME } from '../../src/name.mjs'
import { addPictures } from './installed'
import { PLACE } from './shellWord'
import { TRIAL_WAIT_SECONDS } from './tryAgent'
import { doctorWords, offerWords, startAgain, startWords } from './words'

const page = (file: string): Promise<string> => readFile(new URL(`../../${file}`, import.meta.url), 'utf8')

/** Every sentence of the two commands, with made-up values where a sentence takes some. */
const EVERY_SENTENCE: string[] = [...Object.values(doctorWords), ...Object.values(startWords)].map((sentence) =>
  typeof sentence === 'string' ? sentence : (sentence as (...values: unknown[]) => string)(2, 'b', 'c', 'd'),
)

describe('the sentences of start and doctor', () => {
  it('say who can reach the app word for word', () => {
    expect(doctorWords.reachedHere).toBe('Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.')
  })

  it('say the two cases of another folder word for word', () => {
    // The line is said only where the app that shows now is on another folder: typed as it stands, it must open those.
    expect(startWords.ownDiagrams(2)).toBe('This folder has 2 diagrams of its own in ./diagrams. To run the app on those: npx superglass stop, then npx superglass start --dir ./diagrams. Then a diagram is shown by: npx superglass open <diagram>')
    expect(startWords.ownDiagrams(1)).toBe('This folder has 1 diagram of its own in ./diagrams. To run the app on it: npx superglass stop, then npx superglass start --dir ./diagrams. Then a diagram is shown by: npx superglass open <diagram>')
    expect(startWords.otherFolder('http://127.0.0.1:4317', '/work/diagrams', '/home/ada/superglass-diagrams', startAgain(undefined))).toBe(
      'Superglass is already running at http://127.0.0.1:4317 with the diagrams of /work/diagrams: that is the app that opens now.\nTo run /home/ada/superglass-diagrams instead: npx superglass stop, then npx superglass start',
    )
  })

  it('give the line that runs the folder a person named', () => {
    expect(startAgain('./diagrams')).toBe('npx superglass start --dir ./diagrams')
    expect(startAgain(undefined)).toBe('npx superglass start')
  })

  it('quote a folder so that the shell leaves it as the person wrote it', () => {
    expect(startAgain('My diagrams', false)).toBe("npx superglass start --dir 'My diagrams'")
    expect(startAgain('my $HOME dir', false)).toBe("npx superglass start --dir 'my $HOME dir'")
    expect(startAgain("ada's diagrams", false)).toBe("npx superglass start --dir 'ada'\\''s diagrams'")
    expect(startAgain('C:\\Users\\a b', true)).toBe('npx superglass start --dir "C:\\Users\\a b"')
    expect(startAgain('C:\\Users\\ada', true)).toBe('npx superglass start --dir C:\\Users\\ada')
  })

  it('say, before a line that starts the app again with YOUR-FOLDER in the place of a folder, that your folder belongs there', () => {
    // A folder with a tab cannot stand in a line to copy.
    const unsayable = '/home/ada/My\tdiagrams'
    const again = startAgain(unsayable, false)
    expect(again).toBe('npx superglass start --dir YOUR-FOLDER')
    const yours = `, with your folder in the place of ${PLACE.folder}: `
    const [address, theirs, mine] = ['http://127.0.0.1:5000', '/work/diagrams', '/home/ada/superglass-diagrams']
    const one = [{ said: '1' }]
    expect(offerWords.nothingSetUp(one, true, `${again} --port 5000`)).toBe(`Nothing was set up. Start does not offer it again. To be asked again${yours}${again} --port 5000 --ask`)
    expect(offerWords.leftOut(one, true, again)).toBe(`Skipped: 1. Start does not offer it again. To be asked again${yours}${again} --ask`)
    expect(startWords.sameWorkspace(address, mine, '--port 0', again).split('\n')[1]).toBe(`To run it that way instead${yours}npx superglass stop, then ${again} --port 0`)
    expect(startWords.otherFolder(address, theirs, mine, `${again} --port 5000`).split('\n')[1]).toBe(`To run ${mine} instead${yours}npx superglass stop, then ${again} --port 5000`)
    expect(startWords.otherFolderOfASession(address, theirs, mine, again).split('\n')[1]).toBe(`To run ${mine} beside it${yours}${again} --port 0`)
    expect(startWords.otherHome(2, unsayable, false, 'npx superglass stop', ' --port 5000').endsWith(` To run the app on those${yours}npx superglass stop, then ${again} --port 5000`)).toBe(true)
    expect(startWords.otherHome(1, unsayable, true).endsWith(` To run the app on it${yours}${again} --port 0`)).toBe(true)
  })

  it('say the same on Windows for a folder that a line there does not hold: a letter of another script, a mark, a tilde', () => {
    for (const folder of ['C:\\Users\\ada\\sch\u00e9mas', 'C:\\ws\\R&D', 'C:\\my ws\\notes (1)', 'C:\\PROGRA~1\\ws']) {
      const again = startAgain(folder, true)
      expect(again, folder).toBe('npx superglass start --dir YOUR-FOLDER')
      expect(offerWords.nothingSetUp([{ said: '1' }], true, `${again} --port 5000`), folder).toBe(
        'Nothing was set up. Start does not offer it again. To be asked again, with your folder in the place of YOUR-FOLDER: npx superglass start --dir YOUR-FOLDER --port 5000 --ask',
      )
    }
    expect(offerWords.nothingSetUp([{ said: '1' }], true, `${startAgain('C:\\my ws\\notes', true)} --port 5000`)).toBe('Nothing was set up. Start does not offer it again. To be asked again: npx superglass start --dir "C:\\my ws\\notes" --port 5000 --ask')
  })

  it('say no such words where the line names the folder, also a folder that is spelled YOUR-FOLDER', () => {
    const [address, theirs, mine] = ['http://127.0.0.1:5000', '/work/diagrams', '/home/ada/superglass-diagrams']
    for (const dir of [undefined, './diagrams', 'My diagrams', PLACE.folder, `a --dir ${PLACE.folder}`]) {
      const again = startAgain(dir, false)
      const said = [
        offerWords.nothingSetUp([{ said: '1' }], true, `${again} --port 5000`),
        offerWords.leftOut([{ said: '1' }], true, again),
        startWords.sameWorkspace(address, mine, '--port 0', again),
        startWords.otherFolder(address, theirs, mine, `${again} --port 5000`),
        startWords.otherFolderOfASession(address, theirs, mine, again),
        ...(dir === undefined ? [] : [startWords.otherHome(2, dir, false, 'npx superglass stop', ' --port 5000'), startWords.otherHome(1, dir, true)]),
      ]
      expect(said.filter((sentence) => sentence.includes('in the place of')), String(dir)).toEqual([])
    }
    expect(startAgain(PLACE.folder, false)).toBe(`npx superglass start --dir '${PLACE.folder}'`)
  })

  it('say a signed-out agent once, whichever way the server words it', () => {
    const own = doctorWords.agentSignedOut('Kiro CLI', '3.5.0', undefined)
    expect(own).toBe('Agent: Kiro CLI is installed, version 3.5.0, and nobody is signed in.')
    expect(doctorWords.agentSignedOut('Kiro CLI', '3.5.0', 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.')).toBe('Agent: Kiro CLI is installed, version 3.5.0. Not signed in yet: run "kiro-cli login" in a terminal, then try again.')
    expect(doctorWords.agentSignedOut('Kiro CLI', '3.5.0', 'Run "kiro-cli login".')).toBe(`${own} Run "kiro-cli login".`)
  })

  it('end the line of a missing agent with what to do, also for the one the chat starts with', () => {
    expect(doctorWords.agentMissing('Claude Code', true, 'Install it with: npm install -g @anthropic-ai/claude-code')).toBe(
      'Agent (the chat starts with this one): Claude Code is not installed. Install it with: npm install -g @anthropic-ai/claude-code',
    )
  })

  it('give for a folder beside an agent session’s server the line that starts beside it', () => {
    expect(startWords.ownDiagrams(2, true)).toBe('This folder has 2 diagrams of its own in ./diagrams. To run the app on those: npx superglass start --dir ./diagrams --port 0')
  })

  it('send a person whose server is an agent session’s to a free port, since "stop" leaves that server alone', () => {
    const said = startWords.otherFolderOfASession('http://127.0.0.1:4317', '/work/diagrams', '/home/ada/superglass-diagrams', startAgain(undefined))
    expect(said).toContain('npx superglass start --port 0')
    expect(said).not.toContain('stop,')
  })

  it('never call the app on a person’s own machine an instance, a daemon, a backend or a deploy', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/\b(instance|daemon|backend|deploy)/i)
  })

  it('print no secret’s place: no variable’s value and no login folder', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/API_KEY|TOKEN|\.claude|\.kiro|\.codex/)
  })

  it.each(['docs/running.md', 'docs/cli.md'])('are quoted by %s as the commands say them', async (file) => {
    const text = await page(file)
    const address = 'http://127.0.0.1:4317'
    const quoted = [doctorWords.answers(address), doctorWords.page, doctorWords.workspace('/home/ada/superglass-diagrams', 3), doctorWords.writable, doctorWords.openTabs(2), doctorWords.tools, doctorWords.pictures, doctorWords.reachedHere]
    for (const sentence of quoted) expect(text).toContain(sentence)
    // The trial of an agent: the sentence before it and its line, with the made-up agent of the page.
    for (const sentence of [doctorWords.trialBefore('Claude Code', address, TRIAL_WAIT_SECONDS), doctorWords.trialAnswers('Claude Code'), doctorWords.trialSignedOut('Claude Code')]) expect(text).toContain(sentence)
  })

  it('are quoted by the page of the command line for each kind of a trial', async () => {
    const text = await page('docs/cli.md')
    const name = 'Claude Code'
    const quoted = [
      doctorWords.trialNotInstalled(name),
      doctorWords.trialTimedOut(name),
      doctorWords.trialRefused(name, 'key-refused'),
      doctorWords.trialFault(name, 'unknown', '"the first line that the program wrote"'),
      doctorWords.trialResting(name, 7),
    ]
    for (const sentence of quoted) expect(text).toContain(sentence)
  })

  it('are quoted by the page of running the app, the two cases of another folder too', async () => {
    // A sample under a bullet is indented with it: the sentences are held without that indent.
    const text = (await page('docs/running.md')).replace(/^ +/gm, '')
    const address = 'http://127.0.0.1:4317'
    // The page shows what `start` says in a project's own folder as it is printed there after `npm link`: the command by its name.
    const byItsName = (sentence: string): string => sentence.replaceAll(NAME.npx, NAME.command)
    const quoted = [
      doctorWords.noServer(address),
      byItsName(startWords.ownDiagrams(2)),
      byItsName(startWords.otherFolder(address, '/home/ada/project/diagrams', '/home/ada/superglass-diagrams', startAgain(undefined))),
      startWords.opening(address),
    ]
    for (const sentence of quoted) expect(text).toContain(sentence)
  })

  it.each(['README.md', 'docs/running.md', 'docs/cli.md'])('add pictures in %s by the two lines that doctor gives, with the version of this copy', async (file) => {
    const text = await page(file)
    const [, wanted] = / (playwright-core@[\d.]+), then: /.exec(addPictures('other', process.cwd())) ?? []
    const [, chromium] = /, then: (.*)$/.exec(addPictures('source', process.cwd())) ?? []
    const add = `npm install ${wanted}`
    for (const line of [add, chromium]) expect(text).toContain(line)
    expect([...text.matchAll(/playwright-core@[\d.]*\d/g)].map(([named]) => `npm install ${named}`)).toEqual(expect.arrayContaining([add]))
    expect(text.replaceAll(add, '')).not.toMatch(/playwright-core@|npm install playwright-core/)
  })

  it('show in the page of the command line what doctor says where no server answers', async () => {
    const text = await page('docs/cli.md')
    for (const line of [`no   ${doctorWords.noServer('http://127.0.0.1:4317')}`, `?    ${doctorWords.untilAServer}`]) expect(text).toContain(`\n${line}\n`)
  })

  it('stand in the README where it says who can reach the app and that there is no licence question left', async () => {
    const text = await page('README.md')
    expect(text).toContain('Only your own computer can reach it.')
    expect(text).toContain('npx superglass start')
    expect(text).toContain('npx superglass doctor')
    expect(text).not.toMatch(/Vite|Oxlint|React Compiler/)
  })

  it('stand in the page of running the app where it starts a release', async () => {
    const text = await page('docs/running.md')
    expect(text).toContain('./superglass start')
  })
})
