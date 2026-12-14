import type { DialogExit, DialogRunner } from './folderDialog'

/**
 * A stand-in for the programs of the folder dialog (./folderDialog.ts), for the cases of the dialog and of its
 * route: nothing is started, and each "program" ends when the case says how.
 */

/** A program the stand-in was asked to start. */
export interface Started {
  program: string
  args: readonly string[]
  /** True once the server ended it by its own means. */
  endedByServer: boolean
  /** The program ends as the case says: with nothing said, as a dialog that wrote nothing and ended with 0. */
  finish: (exit?: Partial<DialogExit>) => void
}

/**
 * A runner that starts nothing: every start is kept in `starts`, in the order they came. Where it is `deaf`, a
 * program that the server ends does not end: it ends only when the case says how.
 */
export function standInRunner(starts: Started[], { deaf = false } = {}): DialogRunner {
  return (program, args) => {
    let settle: (exit: DialogExit) => void = () => undefined
    const ended = new Promise<DialogExit>((resolve) => {
      settle = resolve
    })
    const start: Started = { program, args, endedByServer: false, finish: (exit = {}) => settle({ code: 0, output: '', errors: '', ...exit }) }
    starts.push(start)
    return {
      ended,
      end: () => {
        start.endedByServer = true
        if (!deaf) start.finish({ code: null })
      },
    }
  }
}
