/**
 * A ROW OF A SHAPE'S MENU HANDS ITS ADDRESS TO ITS COMMAND.
 *
 * A row about the kept copy of a linked diagram is worded for one address when the menu opens: it names that
 * address's host. Its command reads the selection again at the press. So the row hands its address over for
 * that one press, and the command runs only where it speaks of the same address: a selection that moved while
 * the menu stood open turns the press nowhere.
 */

let pressed: string | undefined

/** Runs what the press of a row runs, with the address that the row was worded for. */
export function pressedFor(address: string, run: () => void): void {
  pressed = address
  try {
    run()
  } finally {
    pressed = undefined
  }
}

/** Whether the press that runs now may speak of this address: any press but a row's, and a row's own address. */
export function pressIsFor(address: string): boolean {
  return pressed === undefined || pressed === address
}
