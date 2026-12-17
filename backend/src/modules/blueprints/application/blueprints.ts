import { randomUUID } from "node:crypto";
import {
  referenceUpdateError,
  schemaVersion,
  type BlueprintDocument,
  type BlueprintMetadata,
} from "@tetrastar/blueprints";

export type Draft = Pick<BlueprintDocument, "name" | "definition">;

export interface BlueprintRepository {
  list(): { items: BlueprintMetadata[]; unavailable: number };
  find(id: string): BlueprintDocument | undefined;
  insert(document: BlueprintDocument): void;
  replace(document: BlueprintDocument, expectedRevision: number): boolean;
  remove(id: string, expectedRevision: number): boolean;
}

export class MissingBlueprint extends Error {}
export class RevisionConflict extends Error {}
export class UnsupportedVersion extends Error {}
export class InvalidDraft extends Error {}

export function blueprintService(repository: BlueprintRepository) {
  function get(id: string) {
    const document = repository.find(id);
    if (!document) throw new MissingBlueprint();
    return document;
  }

  function current(id: string, expectedRevision: number) {
    const document = get(id);
    if (document.revision !== expectedRevision) throw new RevisionConflict();
    return document;
  }

  return {
    list: () => repository.list(),
    get,
    create({ name, definition }: Draft) {
      const now = new Date().toISOString();
      const document = {
        id: randomUUID(),
        schemaVersion,
        name,
        definition,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      } satisfies BlueprintDocument;
      repository.insert(document);
      return document;
    },
    update(id: string, expectedRevision: number, { name, definition }: Draft) {
      const previous = current(id, expectedRevision);
      const problem = referenceUpdateError(previous.definition, definition);
      if (problem) throw new InvalidDraft(problem);
      if (expectedRevision === Number.MAX_SAFE_INTEGER)
        throw new RevisionConflict();
      const document = {
        ...previous,
        name,
        definition,
        revision: expectedRevision + 1,
        updatedAt: new Date().toISOString(),
      };
      if (!repository.replace(document, expectedRevision))
        throw new RevisionConflict();
      return document;
    },
    delete(id: string, expectedRevision: number) {
      current(id, expectedRevision);
      if (!repository.remove(id, expectedRevision))
        throw new RevisionConflict();
    },
  };
}
