# Context

What an agent knows and remembers: memory, a knowledge base, specs and notes in files, and the files that agents share.

**When to use it.** When you want to show what an agent knows as it starts and what it remembers afterwards: its memory, the facts it looks up and the files it
reads.

**How the shapes go together.** A shared filesystem is a zone that holds folders. A memory index is the small part of memory that every session loads, and it
points at the long-term memory behind it. Short-term memory lasts for one session or one task.

- Pack `context`: 11 shapes, all in the category Context (`superglass catalogue --group Context`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Context.
- In the advanced UI: the Library, under Context.
- From a terminal: `superglass catalogue --pack context` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept short-term-memory`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"short-term-memory"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "context"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Strands](../strands/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Short-term memory** (`short-term-memory`): Context that lasts for one session or task.
  - Outline: cylinder. Also found by: scratchpad working.
- **Long-term memory** (`long-term-memory`): What the factory remembers across sessions.
  - Outline: cylinder. Also found by: persistent knowledge history.
- **RAG DB** (`rag-db`): A vector store or knowledge base searched for relevant context.
  - Outline: cylinder. Also found by: retrieval search.
- **AWS context** (`aws-context`): Live facts about your AWS accounts and resources.
  - Outline: cloud. Also found by: amazon account.
- **File-based context** (`file-context`): Rules, specs and notes kept in files, such as AGENTS.md or skills.
  - Outline: sticky note. Label: File context. Also found by: docs markdown instructions.
- **Spec** (`spec`): The written intent the factory builds from.
  - Outline: sticky note. Also found by: requirements prd design plan.
- **Notion** (`notion`): Specs and notes kept in Notion.
  - Outline: box.
- **Memory index** (`memory-index`): The small top layer of memory loaded into every session, pointing at the rest.
  - Outline: sticky note. Also found by: pointer contents.
- **Context graph** (`context-graph`): The organisation's code, services, owners and documents as a graph that grounds an agent before it acts.
  - Outline: cylinder. Also found by: knowledge catalog ownership map.
- **Shared filesystem** (`shared-filesystem`): One file tree in the cloud that every agent and computer opens as if it were a local disk.
  - Outline: zone, which holds other shapes. Also found by: fs nfs drive volume.
- **Folder** (`folder`): A directory in the shared filesystem: definitions, extensions, uploads, hand-off folders.
  - Outline: box. Also found by: dir path.

Notion and the other product names and logos belong to their owners. Apart from AWS's icon on AWS context, the shapes in this pack are Superglass's own
drawings, not the makers' logo files; the picture of Notion recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or
endorsed by them. To use a logo that you have the right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
