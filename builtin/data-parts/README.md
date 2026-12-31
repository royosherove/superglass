# Data parts

Parts of stored data as shapes: record, key, pointer, column, index, schema, query, expiry, ledger and change stream.

**When to use it.** When a drawing shows what a table or a store holds, how a record is found, read and changed, and when it goes. For the store itself, see
Table in Architecture.

**How the shapes go together.** A Table holds Records in Columns, as its Schema says. A Key or an Index finds one Record, a Query reads many. An Expiry says
when one goes, a Ledger keeps each change, a Change stream hands it on and a Pointer names the one that counts now.

- Pack `data-parts`: 10 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Data parts.
- In the advanced UI: the Library, under Data parts.
- From a terminal: `superglass catalogue --pack data-parts` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept data-parts-record`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"data-parts-record"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "data-parts"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data platforms](../data-platforms/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here takes no part when a diagram runs.

- **Record** (`data-parts-record`): One entry of a table or a store: a row, an item or a document.
  - Outline: box.
- **Key** (`data-parts-key`): What finds one record, such as a primary key or a key family.
  - Outline: rounded box. Also found by: partition pk.
- **Pointer** (`data-parts-pointer`): Names the record that counts now, such as the current version.
  - Outline: hexagon. Also found by: flag marker.
- **Column** (`data-parts-column`): One named value that every record of a table has.
  - Outline: box. Also found by: attribute field.
- **Index** (`data-parts-index`): A second way to find records, kept beside the table.
  - Outline: parallelogram. Also found by: lookup.
- **Schema** (`data-parts-schema`): Says which columns a table has and what each may hold.
  - Outline: rounded box. Also found by: structure definition.
- **Query** (`data-parts-query`): A question that reads the records that fit.
  - Outline: hexagon. Also found by: sql scan.
- **Expiry** (`data-parts-expiry`): When a record goes by itself, with nobody deleting it.
  - Outline: ellipse. Also found by: ttl expires.
- **Ledger** (`data-parts-ledger`): Changes written one after another and never altered.
  - Outline: box. Also found by: journal.
- **Change stream** (`data-parts-change-stream`): The changes of a table or a store in the order they happened, for whoever follows them.
  - Outline: pipe. Also found by: cdc feed.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
