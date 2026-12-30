/**
 * Stands in the viewer for the reader of a brand (src/look/brandRead.ts). The colours of a brand stand at the
 * shapes, the connectors and the layers of a drawing, and nothing is drawn from the rules that its settings
 * keep: they are for what is made later. In a still drawing nothing is, so the viewer keeps no brand and says
 * nothing of it, and the readers of a brand from outside say where they are called that it cannot.
 */
import type * as App from '../../look/brandRead'
import { TECH } from '../../name.mjs'
import { stillCannot } from './stillCannot.ts'

const cannot = stillCannot('read a brand')

export const BRAND_LIMITS: typeof App.BRAND_LIMITS = { bytes: 65536, colours: 60, rules: 100, values: 20, pictures: 8, name: 80, faults: 20, work: 1_000_000 }
export const BRAND_FORMAT: typeof App.BRAND_FORMAT = `${TECH.fileMark.written}-brand`
export const BRAND_VERSION: typeof App.BRAND_VERSION = 1

export const rulesLeftSays: typeof App.rulesLeftSays = () => ''
export const picturesLeftSay: typeof App.picturesLeftSay = () => ''
export const readBrandKept: typeof App.readBrandKept = () => ({ faults: [], warnings: [] })
export const readBrand: typeof App.readBrand = cannot
export const readBrandText: typeof App.readBrandText = cannot
