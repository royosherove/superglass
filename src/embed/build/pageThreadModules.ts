/**
 * Stands in the viewer for the package that the text library starts its worker with. Every module that the
 * library defines for a worker runs on the thread of the page here, the way the package itself runs one where
 * a browser gives no worker. Nothing is made into a text, no worker starts and no blob address is written.
 */

interface ModuleSaid {
  dependencies?: readonly unknown[]
  init: (...dependencies: unknown[]) => unknown
}

interface PageThreadModule {
  (...args: unknown[]): Promise<unknown>
  /** What `init` answered, worked out once. */
  made: () => Promise<unknown>
  onMainThread: PageThreadModule
}

const isModule = (dependency: unknown): dependency is PageThreadModule => typeof dependency === 'function' && 'made' in dependency

export function defineWorkerModule(said: ModuleSaid): PageThreadModule {
  let made: Promise<unknown> | undefined
  const workedOut = (): Promise<unknown> => (made ??= Promise.all((said.dependencies ?? []).map((dependency) => (isModule(dependency) ? dependency.made() : dependency))).then((dependencies) => said.init(...dependencies)))
  const module = ((...args: unknown[]) =>
    workedOut().then((answer) => {
      if (typeof answer !== 'function') throw new Error('A module of the text library gave no function to call.')
      return answer(...args)
    })) as PageThreadModule
  module.made = workedOut
  module.onMainThread = module
  return module
}

/** There is no worker to end. */
export function terminateWorker(): void {}
