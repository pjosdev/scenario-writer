// How agents write a reference to an entity: an id, "@handle", "handle", "basename",
// "[[basename]]" or "[[basename|Display Name]]".

/** "[[basename|Name]]" -> "basename": trims, then drops the [[ ]] brackets and any "|label". */
export function stripRefBrackets(ref: string) {
  const withoutBrackets = ref.trim().replace(/^\[\[|\]\]$/g, "");
  const [refBeforeLabel = ""] = withoutBrackets.split("|");
  return refBeforeLabel;
}
