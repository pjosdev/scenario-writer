import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { EntitySummary } from "@workspace/shared/api-types";
import { linkIds, type EntityTypeKey, type Field } from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { TriangleAlertIcon } from "lucide-react";
import { Fragment, type MouseEvent, type ReactNode } from "react";

import { EntityChip } from "../../entities/entity-chip.tsx";
import { useEntitySummary, useOpenEntity } from "../../entities/use-project-entities.ts";
import { useTypeDefinition } from "../../types/type-definitions.ts";
import { typeColorClasses } from "../../types/type-styles.ts";

/** `@sexman.age` in the text: the entity, the field's key, and the label as it was typed. */
export type FieldReferenceAttributes = {
  id: string;
  key: string;
  type: EntityTypeKey;
  label: string;
};

export type FieldReferenceOptions = {
  /** Finds an entity by id, for the plain-text version of the document. */
  findEntity: (entityId: string) => EntitySummary | undefined;
};

export const FIELD_REFERENCE_NODE_NAME = "fieldRef";

/** A live reference to one field of an entity: the text always shows the field's current value. */
export const FieldReference = Node.create<FieldReferenceOptions>({
  name: FIELD_REFERENCE_NODE_NAME,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { findEntity: () => undefined };
  },

  addAttributes() {
    return {
      id: { default: null },
      key: { default: "" },
      type: { default: "character" },
      label: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-field-ref]" }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const attributes = node.attrs as FieldReferenceAttributes;
    return ["span", mergeAttributes(HTMLAttributes, { "data-field-ref": "" }), attributes.label];
  },

  // Plain text resolves to the current value when it can.
  renderText({ node }) {
    const attributes = node.attrs as FieldReferenceAttributes;
    const findEntity = (this.options as FieldReferenceOptions).findEntity;
    const owner = findEntity(attributes.id);
    if (!owner) {
      return attributes.label;
    }
    if (attributes.key === "name") {
      return owner.name;
    }
    const field = owner.fields.find((candidate) => candidate.key === attributes.key);
    if (!field || field.value === "") {
      return attributes.label;
    }
    if (field.kind !== "entity") {
      return field.value;
    }
    const linkedNames = linkIds(field).map((linkedId) => findEntity(linkedId)?.name ?? "?");
    return linkedNames.join(", ");
  },

  addNodeView() {
    return ReactNodeViewRenderer(FieldReferenceView, { as: "span" });
  },
});

/** Keeps the editor's selection where it is when the reference is clicked. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault();
}

function FieldReferenceView({ node }: ReactNodeViewProps) {
  const attributes = node.attrs as FieldReferenceAttributes;

  return (
    <NodeViewWrapper
      as="span"
      className="inline"
      contentEditable={false}
      onMouseDown={keepEditorFocus}
    >
      <FieldReferenceContent attributes={attributes} />
    </NodeViewWrapper>
  );
}

function FieldReferenceContent({ attributes }: { attributes: FieldReferenceAttributes }) {
  const { entity: owner, hasLoaded } = useEntitySummary(attributes.id);
  const typeDefinition = useTypeDefinition(owner?.type ?? attributes.type);
  const colorClasses = typeColorClasses(typeDefinition.color);

  const ownerName = owner?.name ?? attributes.label.split(".")[0] ?? "";
  const referenceName = `${ownerName}.${attributes.key}`;

  if (hasLoaded && !owner) {
    return <BrokenReference label={attributes.label} ownerName={ownerName} />;
  }
  if (attributes.key === "name") {
    return (
      <FieldValue entityId={attributes.id} title={referenceName} textClass={colorClasses.text}>
        {ownerName}
      </FieldValue>
    );
  }

  const field = owner?.fields.find((candidate) => candidate.key === attributes.key);
  if (!field) {
    return (
      <PlaceholderReference
        entityId={attributes.id}
        title={`${ownerName} has no "${attributes.key}" field`}
        isMissing
      >
        {referenceName}
      </PlaceholderReference>
    );
  }
  if (field.value === "") {
    return (
      <PlaceholderReference
        entityId={attributes.id}
        title={`${referenceName} is empty, click to fill it in`}
        textClass={colorClasses.text}
        isMissing={false}
      >
        {referenceName}
      </PlaceholderReference>
    );
  }
  if (field.kind === "entity") {
    return <LinkedEntitiesValue field={field} title={referenceName} />;
  }
  return (
    <FieldValue entityId={attributes.id} title={referenceName} textClass={colorClasses.text}>
      {field.value}
    </FieldValue>
  );
}

/** A filled-in value: the text itself, with a dotted underline in the type's colour. */
function FieldValue({
  entityId,
  title,
  textClass,
  children,
}: {
  entityId: string;
  title: string;
  textClass: string;
  children: ReactNode;
}) {
  const openEntity = useOpenEntity();
  return (
    <span
      className={cn(
        "cursor-pointer rounded-sm underline decoration-current/60 decoration-dotted decoration-2 underline-offset-4 hover:bg-muted",
        textClass,
      )}
      title={title}
      onClick={() => openEntity(entityId)}
    >
      {children}
    </span>
  );
}

/** One chip per linked entity: "Bob, Sue, Al". */
function LinkedEntitiesValue({ field, title }: { field: Field; title: string }) {
  const linkedIds = linkIds(field);
  return (
    <>
      {linkedIds.map((linkedId, index) => (
        <Fragment key={linkedId}>
          <ListSeparator isFirst={index === 0} />
          <EntityChip
            entityId={linkedId}
            fallbackName=""
            fallbackType={field.refType ?? ""}
            title={title}
          />
        </Fragment>
      ))}
    </>
  );
}

function ListSeparator({ isFirst }: { isFirst: boolean }) {
  if (isFirst) {
    return null;
  }
  return <>, </>;
}

/** An empty field, or one the entity doesn't have: the reference's name in a dashed box. */
function PlaceholderReference({
  entityId,
  title,
  textClass,
  isMissing,
  children,
}: {
  entityId: string;
  title: string;
  textClass?: string;
  isMissing: boolean;
  children: ReactNode;
}) {
  const openEntity = useOpenEntity();
  const stateClass = isMissing
    ? "border-border text-muted-foreground line-through"
    : "border-current/50";
  return (
    <span
      className={cn(
        "cursor-pointer rounded-md border border-dashed px-1.5 text-sm font-medium",
        stateClass,
        textClass,
      )}
      title={title}
      onClick={() => openEntity(entityId)}
    >
      {children}
    </span>
  );
}

function BrokenReference({ label, ownerName }: { label: string; ownerName: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 text-sm font-medium text-red-600 outline-1 -outline-offset-1 outline-red-300 dark:bg-red-950 dark:text-red-300 dark:outline-red-800"
      title={`Broken reference: ${ownerName} was deleted`}
    >
      <TriangleAlertIcon className="size-3" />
      {label}
    </span>
  );
}
