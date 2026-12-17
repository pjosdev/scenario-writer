import { createFileRoute } from "@tanstack/react-router";
import {
  EntityLoadFailed,
  EntityLoading,
  EntityPage,
} from "@workspace/ui/features/editor/entity-page.tsx";
import { loadEntityForEditor } from "@workspace/ui/features/entities/use-entity.ts";

export const Route = createFileRoute("/projects/$projectId/entities/$entityId")({
  loader: ({ context, params, preload }) =>
    loadEntityForEditor(context.appClients, params.entityId, preload),
  pendingComponent: EntityLoading,
  errorComponent: EntityLoadFailed,
  component: OpenEntity,
});

function OpenEntity() {
  const { entityId } = Route.useParams();
  return <EntityPage key={entityId} entityId={entityId} />;
}
