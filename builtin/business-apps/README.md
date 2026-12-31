# Business apps

The apps where a company keeps its customers and its sales: a CRM of any make, and five CRMs by name.

**When to use it.** When a drawing shows where the data of a company comes from: its customers, its deals and its service cases. For the tables they end in, see
Data platforms.

**How the shapes go together.** A CRM keeps the customers, whichever product it is; Salesforce, HubSpot, Dynamics 365, Zoho CRM and Pipedrive say which one. An
Ingestion job copies its records into a Data warehouse. An AI agent reads it to answer, or writes to it.

- Pack `business-apps`: 6 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Business apps.
- In the advanced UI: the Library, under Business apps.
- From a terminal: `superglass catalogue --pack business-apps` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept business-apps-crm`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"business-apps-crm"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "business-apps"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: rounded box.

- **CRM** (`business-apps-crm`): Keeps a company's customers and its sales, from the first talk to the signed deal.
  - Also found by: deals.
- **Salesforce** (`business-apps-salesforce`): A CRM: customers, sales and service cases of a company.
- **HubSpot** (`business-apps-hubspot`): A CRM with tools for marketing, sales and customer service.
- **Dynamics 365** (`business-apps-dynamics-365`): Microsoft's business apps: CRM and ERP, sold as separate apps.
- **Zoho CRM** (`business-apps-zoho-crm`): A CRM for sales teams, one of the many Zoho apps.
- **Pipedrive** (`business-apps-pipedrive`): A CRM for smaller companies, built round the stages of a deal.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
