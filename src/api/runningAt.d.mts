/** The sentence by which a server says where it listens, `already` of one that was listening before: see ./runningAt.mjs. */
export function runningAt(address: string, how?: { already?: boolean }): string

/** The address in what a server said, in either form of the sentence: undefined where the sentence is not there. */
export function addressSaid(said: string): string | undefined
