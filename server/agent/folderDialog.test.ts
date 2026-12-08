import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFolderDialog, dialogPrograms, dialogRefusal, OPEN_AT_MOST_MS, runDialogProgram } from './folderDialog'
import { standInRunner } from './folderDialogStandIn'
import type { Started } from './folderDialogStandIn'

/**
 * The computer's own folder dialog (./folderDialog.ts), with a stand-in in place of every program
 * (./folderDialogStandIn.ts): no case runs a program of the system. The cases of the real runner start this
 * very Node with a script of their own.
 */

/** A dialog on a system, with the stand-in runner's starts and the log's lines kept. */
function dialogOn(platform: NodeJS.Platform, env: NodeJS.ProcessEnv = {}) {
  const starts: Started[] = []
  const lines: string[] = []
  return { starts, lines, dialog: createFolderDialog({ platform, env, run: standInRunner(starts), log: (line) => lines.push(line) }) }
}

const SCREEN = { DISPLAY: ':0' }
const PROMPT = 'Choose the folder the agent works in'
const whole = (programs: ReturnType<typeof dialogPrograms>): string[][] => programs.map(({ program, args }) => [program, ...args])

afterEach(() => {
  vi.useRealTimers()
})

describe('the program that opens the folder dialog, and every word of its arguments', () => {
  it('macOS: osascript, by its own place, with one script', () => {
    expect(whole(dialogPrograms('darwin', {}))).toEqual([['/usr/bin/osascript', '-e', `POSIX path of (choose folder with prompt "${PROMPT}")`]])
  })

  it('Windows: the PowerShell that Windows comes with, by its own place, with one script, which writes the path as UTF-8 and nothing when the dialog is closed', () => {
    const script =
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
      'Add-Type -AssemblyName System.Windows.Forms; ' +
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog; ' +
      `$dialog.Description = '${PROMPT}'; ` +
      '$owner = New-Object System.Windows.Forms.Form; ' +
      '$owner.TopMost = $true; ' +
      'if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }'
    const rest = ['-NoProfile', '-NonInteractive', '-STA', '-Command', script]
    expect(whole(dialogPrograms('win32', { SystemRoot: 'D:\\WINNT' }))).toEqual([['D:\\WINNT\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', ...rest]])
    expect(whole(dialogPrograms('win32', {}))).toEqual([['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', ...rest]])
  })

  it('Linux with a screen: zenity, then kdialog', () => {
    const programs = [
      ['zenity', '--file-selection', '--directory', `--title=${PROMPT}`],
      ['kdialog', '--getexistingdirectory', '--title', PROMPT],
    ]
    expect(whole(dialogPrograms('linux', SCREEN))).toEqual(programs)
    expect(whole(dialogPrograms('linux', { WAYLAND_DISPLAY: 'wayland-0' }))).toEqual(programs)
  })

  it('Linux with no screen named: none', () => {
    expect(dialogPrograms('linux', {})).toEqual([])
  })
})

describe('a request for the dialog', () => {
  it('is answered the folder that was chosen, without the slash macOS ends it with, and the log has one line with no path', async () => {
    const { dialog, starts, lines } = dialogOn('darwin')
    const opening = dialog.open()
    starts[0].finish({ output: '/Users/you/code/shop/\n' })
    expect(await opening).toEqual({ dialog: 'chosen', folder: '/Users/you/code/shop' })
    expect(lines).toEqual(['Folder dialog: ran osascript (2 fixed arguments): exit code 0, a folder was chosen.'])
  })

  it('is answered a Windows path as the dialog wrote it', async () => {
    const { dialog, starts } = dialogOn('win32')
    const opening = dialog.open()
    starts[0].finish({ output: 'C:\\Users\\you\\code\\shop' })
    expect(await opening).toEqual({ dialog: 'chosen', folder: 'C:\\Users\\you\\code\\shop' })
  })

  it.each([
    ['darwin', {}, { code: 1, errors: '28:89: execution error: User canceled. (-128)\n' }, 'Folder dialog: ran osascript (2 fixed arguments): exit code 1, the dialog was closed with no folder.'],
    ['win32', {}, { code: 0, output: '' }, 'Folder dialog: ran powershell (5 fixed arguments): exit code 0, the dialog was closed with no folder.'],
    ['linux', SCREEN, { code: 1, errors: 'Gtk-Message: a warning of its own\n' }, 'Folder dialog: ran zenity (3 fixed arguments): exit code 1, the dialog was closed with no folder.'],
  ] as const)('is answered "closed" where the person closed the dialog (%s)', async (platform, env, exit, line) => {
    const { dialog, starts, lines } = dialogOn(platform, env)
    const opening = dialog.open()
    starts[0].finish(exit)
    expect(await opening).toEqual({ dialog: 'closed' })
    expect(lines).toEqual([line])
  })

  it.each([
    ['darwin', { code: 1, errors: 'execution error: No user interaction allowed. (-1713)\n' }, 'Folder dialog: ran osascript (2 fixed arguments): exit code 1, no dialog was shown.'],
    ['win32', { code: 1, errors: 'Add-Type : Cannot add type.\n' }, 'Folder dialog: ran powershell (5 fixed arguments): exit code 1, no dialog was shown.'],
    ['darwin', { code: null }, 'Folder dialog: ran osascript (2 fixed arguments): it was ended by a signal, no dialog was shown.'],
  ] as const)('is answered "none" where the program fails (%s)', async (platform, exit, line) => {
    const { dialog, starts, lines } = dialogOn(platform)
    const opening = dialog.open()
    starts[0].finish(exit)
    expect(await opening).toEqual({ dialog: 'none' })
    expect(lines).toEqual([line])
  })

  it.each([['code/shop\n'], ['/work/shop\n/work/other\n'], ['/work/sh\u0007op\n'], [`/${'a'.repeat(4096)}\n`]])('is answered "none" where what the program wrote is no whole path on one line, as a typed folder must be', async (output) => {
    const { dialog, starts, lines } = dialogOn('linux', SCREEN)
    const opening = dialog.open()
    starts[0].finish({ output })
    expect(await opening).toEqual({ dialog: 'none' })
    expect(lines).toEqual(['Folder dialog: ran zenity (3 fixed arguments): exit code 0, what it wrote is no whole path on one line.'])
  })

  it('goes on to the next program where one is not installed', async () => {
    const { dialog, starts, lines } = dialogOn('linux', SCREEN)
    const opening = dialog.open()
    starts[0].finish({ code: null, notStarted: 'ENOENT' })
    await vi.waitFor(() => expect(starts).toHaveLength(2))
    starts[1].finish({ output: '/work/shop\n' })
    expect(await opening).toEqual({ dialog: 'chosen', folder: '/work/shop' })
    expect(starts.map((start) => start.program)).toEqual(['zenity', 'kdialog'])
    expect(starts.every((start) => !start.endedByServer)).toBe(true)
    expect(lines).toEqual(['Folder dialog: ran kdialog (3 fixed arguments): exit code 0, a folder was chosen.'])
  })

  it('is answered "none" where no program of the system is installed', async () => {
    const { dialog, starts, lines } = dialogOn('linux', SCREEN)
    const opening = dialog.open()
    starts[0].finish({ code: null, notStarted: 'ENOENT' })
    await vi.waitFor(() => expect(starts).toHaveLength(2))
    starts[1].finish({ code: null, notStarted: 'ENOENT' })
    expect(await opening).toEqual({ dialog: 'none' })
    expect(lines).toEqual(['Folder dialog: zenity could not be started (ENOENT); kdialog could not be started (ENOENT): there is no folder dialog this server can open.'])
  })

  it('is answered "none" on a computer that names no screen, and nothing is run', async () => {
    const { dialog, starts, lines } = dialogOn('linux')
    expect(await dialog.open()).toEqual({ dialog: 'none' })
    expect(starts).toEqual([])
    expect(lines).toEqual(['Folder dialog: no program was run, this computer names no screen (DISPLAY, WAYLAND_DISPLAY): there is no folder dialog this server can open.'])
  })
})

describe('the bounds of the dialog', () => {
  it('one dialog is open at a time: a second request starts nothing, and after the first has ended another may open', async () => {
    const { dialog, starts } = dialogOn('darwin')
    const first = dialog.open()
    expect(dialog.open()).toBeNull()
    expect(starts).toHaveLength(1)
    starts[0].finish({ output: '/Users/you/code/shop/\n' })
    await first
    const again = dialog.open()
    expect(again).not.toBeNull()
    expect(starts).toHaveLength(2)
    starts[1].finish()
    expect(await again).toEqual({ dialog: 'closed' })
  })

  it('a dialog nobody answers is ended by the server after five minutes, and not a moment before', async () => {
    vi.useFakeTimers()
    const { dialog, starts, lines } = dialogOn('darwin')
    const opening = dialog.open()
    expect(OPEN_AT_MOST_MS).toBe(5 * 60 * 1000)
    await vi.advanceTimersByTimeAsync(OPEN_AT_MOST_MS - 1)
    expect(starts[0].endedByServer).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(starts[0].endedByServer).toBe(true)
    expect(await opening).toEqual({ dialog: 'closed' })
    expect(lines).toEqual(['Folder dialog: ran osascript (2 fixed arguments): ended by this server after 300 s with no answer.'])
    expect(dialog.open()).not.toBeNull()
  })

  it('a dialog whose asker is gone is ended by the server', async () => {
    const { dialog, starts, lines } = dialogOn('darwin')
    const opening = dialog.open()
    dialog.close()
    expect(starts[0].endedByServer).toBe(true)
    expect(await opening).toEqual({ dialog: 'closed' })
    expect(lines).toEqual(['Folder dialog: ran osascript (2 fixed arguments): ended by this server when nobody waited for it any more.'])
  })

  it('closing with no dialog open does nothing', () => {
    const { dialog, starts } = dialogOn('darwin')
    dialog.close()
    expect(starts).toEqual([])
  })
})

describe('who may open the dialog', () => {
  const own = { thisComputerOnly: true, address: '127.0.0.1', origin: 'http://127.0.0.1:4317' }

  it('the app\'s own page, on this computer, on a server no other computer reaches', () => {
    expect(dialogRefusal(own)).toBeNull()
    expect(dialogRefusal({ ...own, address: '::1' })).toBeNull()
    expect(dialogRefusal({ ...own, address: '::ffff:127.0.0.1' })).toBeNull()
  })

  it('not a server that other computers reach', () => {
    expect(dialogRefusal({ ...own, thisComputerOnly: false })).toMatchObject({ status: 403, code: 'folder-needs-this-computer' })
  })

  it.each([['192.168.1.20'], ['10.0.0.7'], ['::ffff:192.168.1.20'], ['2001:db8::1'], ['1127.0.0.1'], [undefined]])('not a request from another computer (%s)', (address) => {
    expect(dialogRefusal({ ...own, address })).toMatchObject({ status: 403, code: 'folder-needs-this-computer' })
  })

  it('not a request that names no page: a program is not the app', () => {
    expect(dialogRefusal({ ...own, origin: undefined })).toMatchObject({ status: 403, code: 'folder-dialog-needs-the-app' })
  })
})

describe('the runner of the system\'s program', () => {
  it('starts a program from its arguments and hands on what it wrote and how it ended', async () => {
    const script = 'process.stdout.write("/work/shop\\n"); process.stderr.write("said"); process.exitCode = 3'
    expect(await runDialogProgram(process.execPath, ['-e', script]).ended).toEqual({ code: 3, output: '/work/shop\n', errors: 'said' })
  })

  it('hands an argument on as it is: nothing in it is read by a shell', async () => {
    const script = 'process.stdout.write(process.argv[1])'
    expect((await runDialogProgram(process.execPath, ['-e', script, '$(echo no); `echo no`']).ended).output).toBe('$(echo no); `echo no`')
  })

  it('hands the program no key: not a variable named as a key is, not one that a built-in agent\'s recipe lists', async () => {
    const names = ['DIALOG_TEST_API_KEY', 'ANTHROPIC_API_KEY', 'DIALOG_TEST_PLAIN']
    for (const name of names) vi.stubEnv(name, 'placeholder-not-a-key')
    try {
      const script = `process.stdout.write(${JSON.stringify(names)}.filter((name) => process.env[name]).join(','))`
      expect((await runDialogProgram(process.execPath, ['-e', script]).ended).output).toBe('DIALOG_TEST_PLAIN')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('says that a program is not on this computer', async () => {
    expect(await runDialogProgram('arch3d-no-such-dialog-program', []).ended).toMatchObject({ code: null, notStarted: 'ENOENT' })
  })

  it('ends a program that it is asked to end', async () => {
    const running = runDialogProgram(process.execPath, ['-e', 'setInterval(() => undefined, 1000)'])
    running.end()
    running.end()
    expect((await running.ended).code).toBeNull()
  })
})
