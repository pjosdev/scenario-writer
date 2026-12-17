import { mergeAttributes, Node, type Editor } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { EntityTypeKey } from "@workspace/shared/model";

import { EntityChip } from "../../entities/entity-chip.tsx";

/** What a chip in the text stores. `label` is the name when it was inserted (the chip shows the live name). */
export type EntityMentionAttributes = {
  id: string;
  type: EntityTypeKey;
  label: string;
  relation: string | null;
};

export type EntityMentionOptions = {
  /** A chip whose entity was deleted was clicked. `position` is the chip's position in the document. */
  onBrokenChipClick: (editor: Editor, position: number, label: string) => void;
};

export const ENTITY_MENTION_NODE_NAME = "entityMention";

/** A chip in the text linking to an entity. Saving the text turns every chip into a link. */
export const EntityMention = Node.create<EntityMentionOptions>({
  name: ENTITY_MENTION_NODE_NAME,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { onBrokenChipClick: () => {} };
  },

  addAttributes() {
    return {
      id: { default: null },
      type: { default: "character" },
      label: { default: "" },
      relation: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-entity-mention]" }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const attributes = node.attrs as EntityMentionAttributes;
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-entity-mention": "" }),
      attributes.label,
    ];
  },

  renderText({ node }) {
    const attributes = node.attrs as EntityMentionAttributes;
    return attributes.label;
  },

  addNodeView() {
    return ReactNodeViewRenderer(EntityMentionView, { as: "span" });
  },
});

function EntityMentionView({ node, getPos, extension, editor }: ReactNodeViewProps) {
  const attributes = node.attrs as EntityMentionAttributes;
  const options = extension.options as EntityMentionOptions;

  // A broken chip: select it and let the editor open Find with its old name, so picking (or
  // creating) something swaps the chip in place.
  function handleBrokenClick() {
    const position = getPos();
    if (typeof position !== "number") {
      return;
    }
    options.onBrokenChipClick(editor, position, attributes.label);
  }

  return (
    <NodeViewWrapper as="span" className="inline" contentEditable={false}>
      <EntityChip
        entityId={attributes.id}
        fallbackName={attributes.label}
        fallbackType={attributes.type}
        relation={attributes.relation}
        onBrokenClick={handleBrokenClick}
      />
    </NodeViewWrapper>
  );
}
