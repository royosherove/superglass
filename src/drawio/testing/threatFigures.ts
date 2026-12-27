/** What the row says of a file whose fixtures hold no threat model. */
export const NO_THREAT_MODEL = 'none'

/**
 * THE THREAT MODELS OF THE FIXTURES, by the file of rows that reads them: how many of its pages are threat models,
 * and how many shapes of each shape of the pack and of each kind those pages hold together. A file that is not
 * named holds none. A figure moves only where a row is added, or where a page is read as something else.
 */
export const THREAT_FIGURES: Readonly<Record<string, string>> = {
  'fileIconNames.test.ts': '2 pages: azure-key-vault 4, threat-data-store 2, zone 6',
  'filled.test.ts': '1 pages: threat-asset 1, threat-data-store 1, threat-trust-boundary 1',
  'legend.test.ts': '48 pages: box 44, text 304, threat-actor 22, threat-asset 25, threat-control 8, threat-data-store 48, threat-external-entity 1, threat-legend 45, threat-process 999, zone 37',
  'loosePieces.test.ts': '13 pages: threat-data-store 44, threat-external-entity 15, threat-process 1, threat-trust-boundary 1, threat-trust-line 1, zone 1',
  'riders.test.ts': '7 pages: box 1, text 1, threat-actor 2, threat-asset 1004, threat-control 3, threat-data-store 7, threat-external-entity 5, threat-process 2, threat-trust-boundary 1, zone 3',
  'soft.test.ts': '10 pages: box 6, diamond 1, ellipse 1, note 1, roundedBox 1, text 1, threat-actor 1, threat-asset 202, threat-control 1, threat-data-store 9, threat-external-entity 204, threat-multi-process 202, threat-or 1, threat-process 208, threat-step 2, threat-trust-boundary 205, zone 2',
  'threat.test.ts': '11 pages: aws-simple-storage-service 1, box 1, diamond 1, hexagon 1, roundedBox 1, threat-and 205, threat-data-store 413, threat-or 205, threat-trust-line 206',
}
