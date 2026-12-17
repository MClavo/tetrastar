export const blueprintSchemaV1 = `
  CREATE TABLE blueprints (
    id TEXT PRIMARY KEY CHECK(length(id) > 0),
    name TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    schemaVersion INTEGER NOT NULL CHECK(schemaVersion > 0),
    revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991),
    definition TEXT NOT NULL CHECK(json_valid(definition) AND json_type(definition) = 'object')
  ) STRICT;
`;
