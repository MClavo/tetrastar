export const workspaceSchemaV2 = `
  CREATE TABLE workspaces (
    id TEXT PRIMARY KEY CHECK(length(id) > 0),
    name TEXT NOT NULL CHECK(length(trim(name)) > 0),
    rootPath TEXT NOT NULL UNIQUE CHECK(length(rootPath) > 0),
    revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  ) STRICT;
`;
