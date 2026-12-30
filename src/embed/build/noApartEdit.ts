/**
 * Stands in the viewer for the way back of an edit of the flat view into the file (src/model/apartEdit.ts). A
 * still drawing draws its layers apart as the app does, and no hand moves a shape in it.
 */
import type * as App from '../../model/apartEdit'
import { stillCannot } from './stillCannot.ts'

export const apartEdit: typeof App.apartEdit = stillCannot('write an edit into the file')
