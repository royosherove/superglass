/**
 * Stands in the viewer for the page's end of the worker that works runs out (src/factory/lucks/client.ts). A
 * still drawing plays no run: nothing can be asked here, and no worker is made.
 */
import type { Asked } from '../../factory/lucks/client'

export type { Asked }

export const counts = { asks: 0, runs: 0, dropped: 0, workers: 0 }

export function countHere(): void {}

export const canAsk = (): boolean => false

export const ask = (): Asked => ({ n: 0, drop: () => {}, done: Promise.resolve(false) })

export function letWorkerGo(): void {}
