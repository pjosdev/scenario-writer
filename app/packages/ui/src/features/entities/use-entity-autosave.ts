import { useQueryClient } from "@tanstack/react-query";
import type { Entity, EntitySummary } from "@workspace/shared/api-types";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { EntityChanges } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";
import { storeEntitySummary } from "./use-project-entities.ts";

export type SaveState = "idle" | "waiting" | "saving" | "saved" | "failed";

/** How long typing has to pause before the changes are sent. */
const SAVE_DELAY_MILLISECONDS = 500;

/**
 * Saves an entity's changes (name, fields, body) half a second after the last edit, all in one
 * request. Changes made while a save is in flight go in the next one. Anything still waiting is
 * sent when the entity is closed or the window is closed.
 *
 * Saving rebuilds the entity's links on the server, so the links in the cache are updated from the
 * response, and every other entity is marked stale (their "Linked from" may have changed).
 */
export function useEntityAutosave(entityId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const waitingChanges = useRef<EntityChanges>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function hasWaitingChanges() {
    return Object.keys(waitingChanges.current).length > 0;
  }

  async function saveNow() {
    clearTimeout(saveTimer.current);
    if (!hasWaitingChanges()) {
      return;
    }
    const changesToSend = waitingChanges.current;
    waitingChanges.current = {};
    setSaveState("saving");

    try {
      const savedEntity = await apiClient.entities.update(entityId, changesToSend);
      storeSavedEntity(savedEntity);
      if (hasWaitingChanges()) {
        setSaveState("waiting");
      } else {
        setSaveState("saved");
      }
    } catch {
      setSaveState("failed");
    }
  }

  function storeSavedEntity(savedEntity: Entity) {
    // The editor only reads the body when it mounts, so replacing the cached copy is safe.
    queryClient.setQueryData<Entity>(queryKeys.entity(entityId), savedEntity);

    // Keep the name and fields shown in the list: they may have moved on while this request was in
    // flight, and the server drops half-typed field rows (no key yet) that the form still needs.
    const listedEntities = queryClient.getQueryData<EntitySummary[]>(
      queryKeys.projectEntities(savedEntity.projectId ?? ""),
    );
    const listedEntity = listedEntities?.find((candidate) => candidate.id === entityId);
    if (listedEntity) {
      storeEntitySummary(queryClient, {
        ...savedEntity,
        name: listedEntity.name,
        fields: listedEntity.fields,
        coverId: listedEntity.coverId,
      });
    } else {
      storeEntitySummary(queryClient, savedEntity);
    }

    void queryClient.invalidateQueries({
      queryKey: ["entities"],
      predicate: (query) => query.queryKey[1] !== entityId,
    });
  }

  function queueSave(changes: EntityChanges) {
    waitingChanges.current = { ...waitingChanges.current, ...changes };
    setSaveState("waiting");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveNow(), SAVE_DELAY_MILLISECONDS);
  }

  /** Throw away anything waiting (the entity was just deleted). */
  function discardWaitingChanges() {
    clearTimeout(saveTimer.current);
    waitingChanges.current = {};
  }

  const saveWaitingChanges = useEffectEvent(() => {
    if (hasWaitingChanges()) {
      void saveNow();
    }
  });

  // Send anything waiting when the entity is closed, and when the window is closed.
  useEffect(() => {
    window.addEventListener("beforeunload", saveWaitingChanges);
    return () => {
      window.removeEventListener("beforeunload", saveWaitingChanges);
      saveWaitingChanges();
    };
  }, [entityId]);

  return { saveState, queueSave, saveNow, discardWaitingChanges };
}
