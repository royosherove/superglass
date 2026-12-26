# Access and safety

What keeps agents in bounds: an identity, access rules, secrets, a network exit, an audit log, a budget, a kill switch.

**When to use it.** When you want to show what makes an agent safe to run: what it may reach, what it may spend, where its actions are recorded and how a person
stops it.

**How the shapes go together.** Put a budget inside a zone: it limits what everything in that zone may spend. Calls to the network leave through the egress
gateway, and the credential vault adds its secrets to them on the way out. For a sandbox, see Tools.

- Pack `access-and-safety`: 8 shapes, all in the category Access and safety (`superglass catalogue --group "Access and safety"`). `--group` lists a whole
  category, from every pack.
- In the simple UI: the button "Shape…", under Access and safety.
- In the advanced UI: the Library, under Access and safety.
- From a terminal: `superglass catalogue --pack access-and-safety` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept access-policy`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"access-policy"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "access-and-safety"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Cloudflare services](../cloudflare/README.md),
  [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Access policy** (`access-policy`): Who, or which agent, may read or write which folders and call which tools.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found by: permissions iam acl rbac authz rules.
- **Identity** (`identity`): Who an agent is to the tools and services it calls, and who it acts for.
  - Outline: rounded box. Takes no part when a diagram runs. Also found by: oauth login.
- **Secrets** (`secret`): Keys and passwords kept as files in the tree.
  - Outline: sticky note. Also found by: credentials tokens env.
- **Credential vault** (`credential-vault`): Holds secrets outside the sandbox and adds them to outgoing calls.
  - Outline: cylinder. Also found by: kms.
- **Egress gateway** (`egress-gateway`): The only way out of a sandbox to the network: everything is refused unless allowed.
  - Outline: hexagon. Ends as allowed or denied when a diagram runs. Also found by: firewall allowlist outbound.
- **Audit log** (`audit-log`): The record of who did what, and on whose authority.
  - Outline: box. Also found by: trail history compliance.
- **Budget** (`budget`): A limit on what everything in its zone may spend.
  - Outline: box. Takes no part when a diagram runs. Also found by: cost tokens money.
- **Kill switch** (`kill-switch`): A way for a person to stop an agent, a branch or the whole line at once.
  - Outline: hexagon. Takes no part when a diagram runs. Also found by: halt abort emergency pause off.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
