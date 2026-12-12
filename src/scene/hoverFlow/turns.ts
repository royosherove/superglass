/** Passes an answer on to `tell` only when it differs from the answer before; the first answer is held against `false`. */
export function whenItTurns(tell: (is: boolean) => void): (is: boolean) => void {
  let was = false
  return (is) => {
    if (is === was) return
    was = is
    tell(is)
  }
}
