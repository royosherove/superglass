import { spawn } from 'node:child_process'
import path from 'node:path'
import { NAME } from '../../src/name.mjs'
import { isLoopback } from '../ownPage'
import { CONTROL_CHARACTER, MOST_PATH } from './folder'
import { withoutKeys } from './harnesses'
import { KILL_AFTER_MS } from './process'

/**
 * The computer's own folder dialog, opened for the folder button of the chat's header (docs/agent.md, "The
 * folder the agent works in"). A page in a browser is never told a folder's whole path by the browser's own
 * dialog; this server runs on the person's computer and can open the system's, as a desktop app does, and hand
 * the path back.
 *
 * What is run is the system's own program for it, from a fixed list of arguments in which no word comes from a
 * request, and never through a shell (`dialogPrograms`). One dialog is open at a time, and one that nobody
 * answers is ended after five minutes. A dialog is over when its program has ended, whatever that program
 * started and left behind, and a few seconds after this server ended it at the latest. What was run and how
 * it ended is said in the server's log, in one line that never holds the path. The path that comes back is a
 * text like a typed one: the server holds it against its rules for a folder when a message names it
 * (./folder.ts), as it does a typed one.
 */

/** What the dialog says above its folders, on every system. No quote and no backslash: it stands inside each system's own quotes. */
const PROMPT = 'Choose the folder the agent works in'

/** How long a dialog may stay open before the server ends its program. */
export const OPEN_AT_MOST_MS = 5 * 60 * 1000

/** How long what a program wrote in its last moment is waited for after the program has ended, where something that it started keeps its outputs open. */
export const LAST_OUTPUT_WITHIN_MS = 1500

/** How much of what a program writes is kept: a path is at most `MOST_PATH` characters, of up to four bytes each. */
const MOST_OUTPUT = 4 * MOST_PATH

/**
 * A program that opens the system's folder dialog and writes the chosen folder's path. Where the system has one
 * place for it, the program is named by that place and never looked for: a program of the same name in the
 * folder the server was started in, or earlier on the PATH, is not run in its stead.
 */
export interface DialogProgram {
  /** What the log calls it. */
  name: string
  /** What is started: the program's own place, or on Linux its name. */
  program: string
  args: readonly string[]
  /** The exit code with which it says that the dialog was closed with no folder chosen; a program that has none ends with 0 and writes nothing. */
  closedWith?: number
  /** Where that code is a failure's too: what its error output holds when the dialog was closed. */
  closedSays?: string
}

/** macOS: AppleScript's own dialog. Closed, it ends with 1 and "User canceled. (-128)". */
const OSASCRIPT: DialogProgram = {
  name: 'osascript',
  program: '/usr/bin/osascript',
  args: ['-e', `POSIX path of (choose folder with prompt "${PROMPT}")`],
  closedWith: 1,
  closedSays: '(-128)',
}

/**
 * Windows: the folder dialog of Windows Forms, over an owner that keeps it above the browser's window, shown by
 * the PowerShell that Windows itself comes with. The path is written as UTF-8, whatever the console's own
 * encoding; closed, nothing is written.
 */
const powershell = (env: NodeJS.ProcessEnv): DialogProgram => ({
  name: 'powershell',
  program: path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
  args: [
    '-NoProfile',
    '-NonInteractive',
    '-STA',
    '-Command',
    [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      `$dialog.Description = '${PROMPT}'`,
      '$owner = New-Object System.Windows.Forms.Form',
      '$owner.TopMost = $true',
      'if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }',
    ].join('; '),
  ],
})

/** Linux and the rest: GNOME's dialog, then KDE's, whichever is installed. Closed, each ends with 1. */
const ZENITY: DialogProgram = { name: 'zenity', program: 'zenity', args: ['--file-selection', '--directory', `--title=${PROMPT}`], closedWith: 1 }
const KDIALOG: DialogProgram = { name: 'kdialog', program: 'kdialog', args: ['--getexistingdirectory', '--title', PROMPT], closedWith: 1 }

/**
 * The programs that open the folder dialog on a system, in the order they are tried: the next one only where
 * one is not installed. None where the system shows no screen (neither X11 nor Wayland is named).
 */
export function dialogPrograms(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): readonly DialogProgram[] {
  if (platform === 'darwin') return [OSASCRIPT]
  if (platform === 'win32') return [powershell(env)]
  return env.DISPLAY || env.WAYLAND_DISPLAY ? [ZENITY, KDIALOG] : []
}

/** How a dialog's program ended. */
export interface DialogExit {
  /** Null when a signal ended it, or when it never started. */
  code: number | null
  /** What it wrote, and what it wrote as errors. */
  output: string
  errors: string
  /** Set when it could not be started at all: the system's word for why (ENOENT: it is not on this computer). */
  notStarted?: string
}

/** A dialog's program while it runs. */
export interface RunningDialog {
  /** Settles when the program has ended or could not be started. Never rejects. */
  ended: Promise<DialogExit>
  /** Ends the program: asked first, forced after `KILL_AFTER_MS`. Safe to call twice. */
  end: () => void
}

/** Starts a dialog's program. The part a test replaces: no case runs a program of the system. */
export type DialogRunner = (program: string, args: readonly string[]) => RunningDialog

/**
 * Starts the program from its argument list, with no shell, where the server itself stands and with what the
 * server itself was started with, but for the keys: a dialog needs none (`withoutKeys`). Its window is not
 * hidden (`windowsHide`): on Windows that would hide the dialog with it. The program's end is the dialog's:
 * what it wrote is handed on when its outputs are shut, or `LAST_OUTPUT_WITHIN_MS` after its end where something
 * else still holds them, and the outputs are then let go.
 */
export const runDialogProgram: DialogRunner = (program, args) => {
  const child = spawn(program, [...args], { shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: withoutKeys(process.env) })
  let output = ''
  let errors = ''
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    if (output.length < MOST_OUTPUT) output += chunk
  })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    if (errors.length < MOST_OUTPUT) errors += chunk
  })
  let force: ReturnType<typeof setTimeout> | null = null
  let late: ReturnType<typeof setTimeout> | null = null
  const ended = new Promise<DialogExit>((resolve) => {
    child.once('error', (error: NodeJS.ErrnoException) => resolve({ code: null, output, errors, notStarted: error.code ?? error.message }))
    child.once('exit', (code) => {
      const settle = (): void => resolve({ code, output, errors })
      child.once('close', settle)
      late = setTimeout(settle, LAST_OUTPUT_WITHIN_MS)
      late.unref()
    })
  }).finally(() => {
    if (force) clearTimeout(force)
    if (late) clearTimeout(late)
    child.stdout.destroy()
    child.stderr.destroy()
  })
  return {
    ended,
    end: () => {
      if (force) return
      child.kill('SIGTERM')
      force = setTimeout(() => child.kill('SIGKILL'), KILL_AFTER_MS)
      force.unref()
    },
  }
}

/** What a request for the dialog is answered: a folder was chosen, the person closed the dialog, or this computer has no dialog this server can open. */
export type DialogAnswer = { dialog: 'chosen'; folder: string } | { dialog: 'closed' } | { dialog: 'none' }

/**
 * The folder a program wrote: its output without the line's end, and without the slash macOS ends a folder
 * with. Null where that is no whole path on one line, as a typed folder must be (./folder.ts).
 */
function chosenFolder(output: string, platform: NodeJS.Platform): string | null {
  const line = output.replace(/\r?\n$/, '')
  const folder = line.length > 1 && line.endsWith('/') ? line.slice(0, -1) : line
  const whole = (platform === 'win32' ? path.win32 : path.posix).isAbsolute(folder)
  return whole && folder.length <= MOST_PATH && !CONTROL_CHARACTER.test(folder) ? folder : null
}

/** What a program's end means, and how the log says it. A failure is answered as no dialog: the page then has the person write the path. */
export function dialogEnd(program: DialogProgram, exit: DialogExit, platform: NodeJS.Platform): { answer: DialogAnswer; said: string } {
  const how = exit.code === null ? 'it was ended by a signal' : `exit code ${exit.code}`
  if (exit.code === 0 && exit.output.trim() === '') return { answer: { dialog: 'closed' }, said: `${how}, the dialog was closed with no folder` }
  if (exit.code === 0) {
    const folder = chosenFolder(exit.output, platform)
    return folder === null ? { answer: { dialog: 'none' }, said: `${how}, what it wrote is no whole path on one line` } : { answer: { dialog: 'chosen', folder }, said: `${how}, a folder was chosen` }
  }
  const closed = exit.code === program.closedWith && (program.closedSays === undefined || exit.errors.includes(program.closedSays))
  return closed ? { answer: { dialog: 'closed' }, said: `${how}, the dialog was closed with no folder` } : { answer: { dialog: 'none' }, said: `${how}, no dialog was shown` }
}

/** The parts of the dialog that a test replaces; each has the system's own as its default. */
export interface DialogParts {
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  run: DialogRunner
  /** One line of the server's log. */
  log: (line: string) => void
  /** How long a dialog may stay open. */
  openAtMostMs: number
}

export interface FolderDialog {
  /** Opens the dialog and settles with what came of it. Null while a dialog is open: there is one at a time. */
  open: () => Promise<DialogAnswer> | null
  /** Ends the program of a dialog that is open: whoever asked is gone, or the server is closing. */
  close: () => void
}

export function createFolderDialog(parts: Partial<DialogParts> = {}): FolderDialog {
  const { platform = process.platform, env = process.env, run = runDialogProgram, log = console.error, openAtMostMs = OPEN_AT_MOST_MS } = parts
  let running: RunningDialog | null = null
  let isOpen = false
  /** Why this server ended the open dialog's program itself, where it did. */
  let endedBecause: string | null = null
  /** Answers the open dialog as one that this server ended, where its program does not end when it is ended. */
  let giveUp = (): void => undefined

  const endOpen = (because: string): void => {
    if (running === null) return
    endedBecause = because
    running.end()
    setTimeout(giveUp, KILL_AFTER_MS + LAST_OUTPUT_WITHIN_MS).unref()
  }

  /** Tries the system's programs in their order, until one starts. */
  async function ask(): Promise<DialogAnswer> {
    const notHere: string[] = []
    for (const program of dialogPrograms(platform, env)) {
      const ran = `ran ${program.name} (${program.args.length} fixed arguments)`
      endedBecause = null
      running = run(program.program, program.args)
      const bound = setTimeout(() => endOpen(`after ${Math.round(openAtMostMs / 1000)} s with no answer`), openAtMostMs)
      const givenUp = new Promise<null>((resolve) => {
        giveUp = () => resolve(null)
      })
      const exit = await Promise.race([running.ended, givenUp])
      clearTimeout(bound)
      running = null
      if (exit?.notStarted !== undefined) {
        notHere.push(`${program.name} could not be started (${exit.notStarted})`)
        continue
      }
      if (exit === null || endedBecause !== null) {
        log(`Folder dialog: ${ran}: ended by this server ${endedBecause}.`)
        return { dialog: 'closed' }
      }
      const { answer, said } = dialogEnd(program, exit, platform)
      log(`Folder dialog: ${ran}: ${said}.`)
      return answer
    }
    log(`Folder dialog: ${notHere.length > 0 ? notHere.join('; ') : 'no program was run, this computer names no screen (DISPLAY, WAYLAND_DISPLAY)'}: there is no folder dialog this server can open.`)
    return { dialog: 'none' }
  }

  return {
    open() {
      if (isOpen) return null
      isOpen = true
      return ask().finally(() => {
        isOpen = false
      })
    },
    close() {
      endOpen('when nobody waited for it any more')
    },
  }
}

/** Who asks for the dialog, as the server and the request say it. */
export interface DialogAsker {
  /** True where the server answers this computer alone (it was not started with `--host`). */
  thisComputerOnly: boolean
  /** The address the request came from, as its socket says it. */
  address: string | undefined
  /** The page the request says it comes from. The agent's routes let in this server's own page and no other; a program names none. */
  origin: string | undefined
}

export interface DialogRefusal {
  status: 403
  code: 'folder-needs-this-computer' | 'folder-dialog-needs-the-app'
  error: string
}

const NOT_THIS_COMPUTER = 'This server answers other computers too, or this request came from one: a folder dialog opens only on the computer the server runs on, for the app it serves there.'
const NOT_THE_APP = `The folder dialog opens for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`

/**
 * Why a request opens no dialog; null where it may. A dialog is a window on the person's own screen: it opens
 * for a request that came from this computer, to a server no other computer reaches, from the app's own page.
 */
export function dialogRefusal(asker: DialogAsker): DialogRefusal | null {
  if (!asker.thisComputerOnly || !isLoopback(asker.address)) return { status: 403, code: 'folder-needs-this-computer', error: NOT_THIS_COMPUTER }
  if (asker.origin === undefined) return { status: 403, code: 'folder-dialog-needs-the-app', error: NOT_THE_APP }
  return null
}

/** What a request is answered while a dialog is open. */
export const DIALOG_IS_OPEN = 'A folder dialog is open on this computer already. Choose a folder there, or close it, then ask again.'
