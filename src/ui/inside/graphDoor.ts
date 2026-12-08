import type { FactoryGraph } from '../../factory/engine/types'

/**
 * How the lists come by the graph the runtime already holds, without loading the runtime themselves: the panel
 * and the bar by the selection are built so that they run without it (their sections come in through slots),
 * and the name the app chooses is the one thing here that needs it. The stage's layer of this feature
 * (`src/scene/inside/InsideLayer.tsx`), which lives where the runtime is, hands the reader in while it is
 * mounted. With no reader the tooltip says "Goes in where the app chooses" without a name.
 */
let reader: (() => FactoryGraph) | null = null

/** Hands in the reader of the runtime's graph, or takes it back with null. */
export function registerInsideGraph(read: (() => FactoryGraph) | null): void {
  reader = read
}

/** The graph of the document on the stage as the runtime holds it, when somebody handed its reader in. */
export function graphNow(): FactoryGraph | undefined {
  try {
    return reader?.()
  } catch {
    return undefined
  }
}
