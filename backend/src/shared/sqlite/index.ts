import { DatabaseSync } from "node:sqlite";

function migrate(db: DatabaseSync, migrations: readonly string[]) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (
      typeof version !== "number" ||
      version < 0 ||
      version > migrations.length
    ) {
      throw new Error("Unsupported Tetrastar database version.");
    }

    // Each entry advances the database by one version. Append new entries.
    for (const sql of migrations.slice(version)) db.exec(sql);
    if (version < migrations.length) {
      db.exec(`PRAGMA user_version = ${migrations.length}`);
    }
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

export function openDatabase(path: string, migrations: readonly string[]) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  try {
    migrate(db, migrations);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
