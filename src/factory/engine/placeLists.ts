/** A typed array that is at least `need` long: the array itself, or a longer one that holds what it held. */
export function grown<T extends Int32Array | Float64Array | Uint8Array>(array: T, need: number): T {
  if (need <= array.length) return array
  const next = new (array.constructor as new (length: number) => T)(Math.max(need, array.length * 2, 1024))
  next.set(array)
  return next
}

/**
 * Lists of places of a record (of its spans, or of its items), each list at a place too: numbers in typed
 * arrays, with no object for a list or for a member. A member is in one list at the most and is added once,
 * after the members its list has: a list is read in the order it was added in.
 */
export class PlaceLists {
  /** By list: its first and its last member, each plus one (0: the list has none). */
  private head = new Int32Array(0)
  private tail = new Int32Array(0)
  /** By member: the member after it, plus one; and the one before it, where the lists are read backwards too. */
  private after = new Int32Array(0)
  private before: Int32Array | null

  constructor(backwards = false) {
    this.before = backwards ? new Int32Array(0) : null
  }

  add(list: number, member: number): void {
    this.head = grown(this.head, list + 1)
    this.tail = grown(this.tail, list + 1)
    this.after = grown(this.after, member + 1)
    const last = this.tail[list]
    if (last === 0) this.head[list] = member + 1
    else this.after[last - 1] = member + 1
    if (this.before) {
      this.before = grown(this.before, member + 1)
      this.before[member] = last
    }
    this.tail[list] = member + 1
  }

  /** The first member of a list; -1 for a list with none. */
  first(list: number): number {
    return list < this.head.length ? this.head[list] - 1 : -1
  }

  /** The last member of a list; -1 for a list with none. */
  last(list: number): number {
    return list < this.tail.length ? this.tail[list] - 1 : -1
  }

  /** The member after a member of a list; -1 after the last, and for what is in no list. */
  next(member: number): number {
    return member < this.after.length ? this.after[member] - 1 : -1
  }

  /** The member before a member of a list that is read backwards too; -1 before the first, and for what is in no list. */
  previous(member: number): number {
    return this.before && member < this.before.length ? this.before[member] - 1 : -1
  }
}

/**
 * Lists named by an id of the record: the piece of work that items and spans are of. An id that is the place of
 * an item at the head of the record, where every item's id is its place, names its list by itself. Any other id
 * gets a list of its own the first time it is seen, and keeps it.
 */
export class ListsById {
  private readonly lists = new PlaceLists()
  /** The lists of the ids that are not such a place, by id: made for the first of them. */
  private apart: Map<number, number> | null = null

  /** The list of an id: twice its place, or twice its number among the ids apart, plus one. -1: it has none yet. */
  private listOf(id: number, places: number): number {
    const apart = this.apart?.get(id)
    if (apart !== undefined) return apart
    return Number.isInteger(id) && id >= 0 && id < places ? id * 2 : -1
  }

  /** Adds a member to the list of an id. `places`: how many items at the head of the record have their place as their id. */
  add(id: number, member: number, places: number): void {
    let list = this.listOf(id, places)
    if (list < 0) {
      this.apart ??= new Map()
      list = this.apart.size * 2 + 1
      this.apart.set(id, list)
    }
    this.lists.add(list, member)
  }

  /** The first member of the list of an id; -1 for an id with none. */
  first(id: number): number {
    const list = this.listOf(id, Infinity)
    return list < 0 ? -1 : this.lists.first(list)
  }

  /** The member after a member; -1 after the last of its list. */
  next(member: number): number {
    return this.lists.next(member)
  }

  /** The members of the list of an id, in order. */
  of(id: number): number[] {
    const members: number[] = []
    for (let member = this.first(id); member >= 0; member = this.next(member)) members.push(member)
    return members
  }
}
