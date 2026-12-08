/**
 * WHAT THE LIST OF COMMANDS WAS OPENED FOR. "/" is the key the app teaches for adding a shape by its name: a list opened by it leads with the shape that was
 * typed, also where the drawing already holds a shape of that name (`withItems` of ./onDrawing.ts). Opened any other way (Mod+K, the rail's button, a menu, a
 * tutorial's step) the list is for anything, and a name on the drawing may lead. The command that opens the list says here how, each time it runs
 * (../defs/help.ts). The list of a pulled connector opens by a door of its own and offers shapes alone: it never asks.
 */
let toAddAShape = false

/** Said by the command that opens the list, as it runs. */
export function listOpened(by: { toAddAShape: boolean }): void {
  toAddAShape = by.toAddAShape
}

/** True where the list was last opened by the key that adds a shape by its name. */
export function openedToAddAShape(): boolean {
  return toAddAShape
}
