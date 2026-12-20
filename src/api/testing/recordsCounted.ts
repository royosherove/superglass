import type { SimulateOptions } from '../../factory/engine'
import type { FactoryRun } from '../../model/types'

type Engine = typeof import('../../factory/engine')

/**
 * What a row sees of the records that the engine made: each as long as something holds it, how many were held as
 * each run began, and the bounds that the first run takes where a row gives some.
 */
export interface RecordsSeen {
  records: WeakRef<object>[]
  alive: number[]
  first: SimulateOptions['limits'] | undefined
}

/** Nothing seen yet, with the first run under `first` where that is given. */
export function seeAnew(seen: RecordsSeen, first?: SimulateOptions['limits']): void {
  seen.records.length = 0
  seen.alive.length = 0
  seen.first = first
}

/**
 * The engine with its records counted, for a file that mocks the engine with it. Every run of a request begins at
 * `startSimulation`: the records worked out before it are counted then, after collections asked for by name, so
 * that what nothing holds any more is gone.
 */
export async function withRecordsCounted(engine: Engine, seen: RecordsSeen): Promise<Engine> {
  const v8 = await import('node:v8')
  const vm = await import('node:vm')
  v8.setFlagsFromString('--expose-gc')
  const collect = vm.runInNewContext('gc') as () => void
  const held = (): number => {
    // Twice: a collection that was under way already keeps what it had marked while that was still held.
    collect()
    collect()
    return seen.records.filter((record) => record.deref() !== undefined).length
  }
  const startSimulation: Engine['startSimulation'] = (graph, of, options) => {
    seen.alive.push(held())
    const limits = seen.alive.length === 1 ? seen.first : undefined
    const made = engine.startSimulation(graph, of, limits ? { ...options, limits } : options)
    let told = false
    return {
      get computedTo() {
        return made.computedTo
      },
      get done() {
        return made.done
      },
      advance: (until, most) => made.advance(until, most),
      get run(): FactoryRun {
        if (made.done && !told) seen.records.push(new WeakRef(made.run))
        told ||= made.done
        return made.run
      },
    }
  }
  return { ...engine, startSimulation }
}
