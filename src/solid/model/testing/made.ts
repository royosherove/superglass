/**
 * A count of what a piece of code makes, taken from outside it: while `work` runs, every array of numbers and
 * every buffer that is made by a length is written down. So "nothing was made" is seen, not promised.
 */
const MADE_BY_A_LENGTH = ['ArrayBuffer', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array']

/** The lengths of everything that was made by a length while `work` ran, in the order it was made. */
export async function lengthsMadeIn(work: () => unknown): Promise<number[]> {
  const made: number[] = []
  const real = MADE_BY_A_LENGTH.map((name) => Reflect.get(globalThis, name) as new (...args: unknown[]) => object)
  const counting = (maker: new (...args: unknown[]) => object): object =>
    new Proxy(maker, {
      construct(target, args, self) {
        if (typeof args[0] === 'number') made.push(args[0])
        return Reflect.construct(target, args, self)
      },
    })
  MADE_BY_A_LENGTH.forEach((name, at) => Reflect.set(globalThis, name, counting(real[at])))
  try {
    await work()
  } finally {
    MADE_BY_A_LENGTH.forEach((name, at) => Reflect.set(globalThis, name, real[at]))
  }
  return made
}
