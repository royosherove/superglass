import { ADD_FILE, AS_PICTURE } from '../../drop/words'
import { addAsPictureInstead, standingOffer } from '../../scene/overlay/asPicture'
import { useUI } from '../../store/uiStore'
import { DOWNLOAD, downloadFileOf, selectedFileShape } from '../../ui/fileShape/download'
import { isKept, KEEP_SHAPE, MY_SHAPES, TAKE_OUT } from '../../ui/myShapes/kept'
import { keepShape, removeKept, selectedOwnShape, useKept } from '../../ui/myShapes/store'
import type { Said } from '../../ui/myShapes/store'
import { toast } from '../context'
import { pickFiles } from '../images'
import type { CommandDef } from '../meta'

const say = ({ words, tone }: Said): void => toast(words, tone)

/** The selected shape of one's own, where it is kept (`kept` true) or where it is not yet (`kept` false); else null. */
function selectedOwn(kept: boolean) {
  const shape = selectedOwnShape()
  return shape && isKept(useKept.getState().kept, shape) === kept ? shape : null
}

/**
 * The commands of shapes a person brings in as files (an SVG that is dragged onto the page
 * becomes a shape): a file chosen with the keys, the way out for an SVG that lost something,
 * "My shapes", and the file a file shape holds, given back.
 */
export function customCommands(): CommandDef[] {
  return [
    {
      id: 'insert.file',
      title: ADD_FILE,
      group: 'Insert',
      keywords: 'add attach choose browse other pdf document spreadsheet text zip 3d model glb gltf stl obj 3mf ply amf drop drag shape upload',
      run: () => {
        // The stage's road of a drop is asked for when files were chosen: this file is read before the stage is.
        void pickFiles('').then(async (files) => {
          if (files.length > 0) await (await import('../../scene/overlay/FileDrop')).takeChosenFiles(files)
        })
      },
      meta: { hint: 'Any file, as if dragged onto the drawing: a PDF, a 3D model' },
    },
    {
      id: 'insert.asPicture',
      title: AS_PICTURE,
      group: 'Insert',
      keywords: 'svg flat image photo exactly as drawn whole gradient text lost left out keep instead of shape',
      enabled: () => standingOffer() !== null,
      run: addAsPictureInstead,
      meta: {
        hint: 'The SVG you just added, flat and exactly as it was drawn',
        unavailable: 'For an SVG that just lost something as it became a shape',
      },
    },
    {
      id: 'insert.myShapes',
      title: MY_SHAPES,
      group: 'Insert',
      keywords: 'pack packs icons import custom own kept saved reuse again library favourites drawing figure picture logo lego place',
      run: () => useUI.getState().openDialog('myShapes'),
      meta: { hint: 'Your own shapes, the ones you kept, and the packs of icons in your workspace' },
    },
    {
      id: 'insert.keepShape',
      title: KEEP_SHAPE,
      group: 'Insert',
      keywords: 'save store remember reuse again favourite custom own library icon logo',
      enabled: () => selectedOwn(false) !== null,
      run: () => {
        const shape = selectedOwn(false)
        if (shape) say(keepShape(shape))
      },
      meta: { hint: 'Keeps the selected shape in this browser, to place it in any diagram', unavailable: 'Select one drawing, figure, picture or file of your own that is not kept yet' },
    },
    {
      id: 'insert.unkeepShape',
      title: TAKE_OUT.title,
      group: 'Insert',
      keywords: 'remove from forget delete kept saved custom own library',
      enabled: () => selectedOwn(true) !== null,
      run: () => {
        const shape = selectedOwn(true)
        if (shape) say(removeKept(shape))
      },
      meta: { hint: 'Takes the selected shape out of the ones kept in this browser', unavailable: 'Select one shape that is kept in my shapes' },
    },
    {
      id: 'file.download',
      title: DOWNLOAD,
      group: 'File',
      keywords: 'save get back attachment pdf model document picture held stored',
      enabled: () => selectedFileShape() !== null,
      run: () => {
        const shape = selectedFileShape()
        if (shape) void downloadFileOf(shape)
      },
      meta: { hint: 'The file the selected shape holds, saved as it came under its own name', unavailable: 'Select one shape that holds a file' },
    },
  ]
}
