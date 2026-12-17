import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import {
  DuplicateDirectory,
  type Workspace,
  type WorkspaceRepository,
} from "../application/workspaces.ts";

function workspace(row: Record<string, SQLOutputValue>): Workspace {
  const { id, name, rootPath, revision, createdAt, updatedAt } = row;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof rootPath !== "string" ||
    typeof revision !== "number" ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  )
    throw new Error("Invalid stored workspace.");
  return { id, name, rootPath, revision, createdAt, updatedAt };
}

function write<T>(operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    // SQLITE_CONSTRAINT_UNIQUE (the primary key has a distinct extended code).
    if (error instanceof Error && "errcode" in error && error.errcode === 2067)
      throw new DuplicateDirectory();
    throw error;
  }
}

export function sqliteWorkspaceRepository(
  db: DatabaseSync,
): WorkspaceRepository {
  const columns = "id, name, rootPath, revision, createdAt, updatedAt";
  const list = db.prepare(
    `SELECT ${columns} FROM workspaces ORDER BY updatedAt DESC, id`,
  );
  const find = db.prepare(`SELECT ${columns} FROM workspaces WHERE id = ?`);
  const insert = db.prepare(
    `INSERT INTO workspaces (${columns}) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const update =
    db.prepare(`UPDATE workspaces SET name = ?, rootPath = ?, updatedAt = ?, revision = revision + 1
    WHERE id = ? AND revision = ?`);
  const remove = db.prepare(
    "DELETE FROM workspaces WHERE id = ? AND revision = ?",
  );
  return {
    list: () => list.all().map(workspace),
    find(id) {
      const row = find.get(id);
      return row && workspace(row);
    },
    insert({ id, name, rootPath, revision, createdAt, updatedAt }) {
      write(() =>
        insert.run(id, name, rootPath, revision, createdAt, updatedAt),
      );
    },
    replace({ id, name, rootPath, updatedAt }, expectedRevision) {
      return (
        write(() => update.run(name, rootPath, updatedAt, id, expectedRevision))
          .changes === 1
      );
    },
    remove: (id, expectedRevision) =>
      remove.run(id, expectedRevision).changes === 1,
  };
}
