/**
 * The first words of the line that ends a run's own text: "Simulated in <the product's name>, run 7." The three
 * texts of a run say them from here (src/api/factoryText.ts, src/factory/bottleneck/text.ts and the Simulate
 * view's own text), and `withBlock` of src/api/factoryText.ts finds that line again by them: one place, so that
 * the writers and the finder cannot part.
 */

import { NAME } from '../../name.mjs'

export const SIMULATED = `Simulated in ${NAME.display}`
