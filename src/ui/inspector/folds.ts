/**
 * How the sections that only one of the two interfaces has were left, open or folded, when they went out of the
 * properties panel (see KeptSection.tsx). For this session, like every fold of the panel.
 */
const leftOpen = new Map<string, boolean>()

/** Whether the section was open when it left the panel; undefined when it has not been in it yet. */
export function foldLeft(name: string): boolean | undefined {
  return leftOpen.get(name)
}

export function noteFold(name: string, open: boolean): void {
  leftOpen.set(name, open)
}

/** Forgets how the sections were left: a test starts from a panel nobody has folded anything in. */
export function forgetFolds(): void {
  leftOpen.clear()
}
