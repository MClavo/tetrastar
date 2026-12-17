import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import {
  parseDocument,
  parseMetadata,
  schemaVersion,
  type BlueprintMetadata,
} from "@tetrastar/blueprints";
import {
  UnsupportedVersion,
  type BlueprintRepository,
} from "../application/blueprints.ts";

function migrate(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version === 0) {
      db.exec(`
        CREATE TABLE blueprints (
          id TEXT PRIMARY KEY CHECK(length(id) > 0),
          name TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL,
          schemaVersion INTEGER NOT NULL CHECK(schemaVersion > 0),
          revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991),
          definition TEXT NOT NULL CHECK(json_valid(definition) AND json_type(definition) = 'object')
        ) STRICT;
        PRAGMA user_version = 1;
      `);
    } else if (version !== 1) {
      throw new Error("Unsupported Tetrastar database version.");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function supported(
  row: Record<string, SQLOutputValue>,
): Record<string, SQLOutputValue> {
  if (row.schemaVersion !== BigInt(schemaVersion))
    throw new UnsupportedVersion();
  // The table constrains revisions to JavaScript's safe integer range.
  const { revision } = row;
  return {
    ...row,
    schemaVersion,
    revision:
      typeof revision === "bigint" ? Number(revision) : (revision ?? null),
  };
}

function prepareRepository(db: DatabaseSync): BlueprintRepository {
  const columns = "id, name, createdAt, updatedAt, schemaVersion, revision";
  const list = db.prepare(
    `SELECT ${columns} FROM blueprints ORDER BY updatedAt DESC, id`,
  );
  const find = db.prepare(
    `SELECT ${columns}, definition FROM blueprints WHERE id = ?`,
  );
  // SQLite versions can exceed the JavaScript safe integer range.
  list.setReadBigInts(true);
  find.setReadBigInts(true);
  const insert = db.prepare(
    `INSERT INTO blueprints (${columns}, definition) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const update =
    db.prepare(`UPDATE blueprints SET name = ?, updatedAt = ?, definition = ?, revision = revision + 1
    WHERE id = ? AND revision = ?`);
  const remove = db.prepare(
    "DELETE FROM blueprints WHERE id = ? AND revision = ?",
  );
  return {
    list() {
      const items: BlueprintMetadata[] = [];
      let unavailable = 0;
      for (const row of list.all()) {
        try {
          items.push(parseMetadata(supported(row)));
        } catch {
          unavailable++;
        }
      }
      return { items, unavailable };
    },
    find(id) {
      const row = find.get(id);
      if (!row) return undefined;
      const { definition, ...metadata } = supported(row);
      if (typeof definition !== "string")
        throw new Error("Invalid stored definition.");
      const decoded: unknown = JSON.parse(definition);
      return parseDocument({ ...metadata, definition: decoded });
    },
    insert(document) {
      const {
        id,
        name,
        createdAt,
        updatedAt,
        schemaVersion,
        revision,
        definition,
      } = document;
      insert.run(
        id,
        name,
        createdAt,
        updatedAt,
        schemaVersion,
        revision,
        JSON.stringify(definition),
      );
    },
    replace(document, expectedRevision) {
      return (
        update.run(
          document.name,
          document.updatedAt,
          JSON.stringify(document.definition),
          document.id,
          expectedRevision,
        ).changes === 1
      );
    },
    remove: (id, expectedRevision) =>
      remove.run(id, expectedRevision).changes === 1,
  };
}

export function openBlueprintDatabase(path: string) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  try {
    migrate(db);
    return { repository: prepareRepository(db), close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}
