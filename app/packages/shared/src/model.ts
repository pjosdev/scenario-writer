// The data model shared by the API server, the web app and the desktop app.

// Every project has stories (the documents you write in) plus its own entity types. New projects
// start with Character, Event and Place; people can rename, restyle, remove and add more.
export const STORY = "story";

/** A type key: "story" or one of the project's `entity_types` keys. Keys never change once created. */
export type EntityTypeKey = string;

// A user-defined metadata field. `entity` fields hold another entity's id in `value`
// (and become links with relation = key); `text` fields hold a plain string.
// `multi` entity fields (e.g. "enemies") hold several ids, comma-separated: use linkIds / withLinkIds.
export type FieldKind = "text" | "entity";
export type Field = {
  key: string;
  kind: FieldKind;
  value: string;
  refType?: EntityTypeKey;
  multi?: boolean;
};

/** The ids an entity-kind field links to (none for text fields). */
export function linkIds(field: Field): string[] {
  if (field.kind !== "entity") {
    return [];
  }
  const ids = field.value.split(",").map((id) => id.trim());
  return ids.filter((id) => id !== "");
}

/** Set a link field's ids (deduped; a single-link field keeps only the first). */
export function withLinkIds(field: Field, ids: string[]): Field {
  const trimmedIds = ids.map((id) => id.trim()).filter((id) => id !== "");
  const uniqueIds = [...new Set(trimmedIds)];

  let keptIds = uniqueIds;
  if (!field.multi) {
    keptIds = uniqueIds.slice(0, 1);
  }

  return { ...field, value: keptIds.join(",") };
}

function textField(key: string): Field {
  return { key, kind: "text", value: "" };
}

function linkField(key: string, refType: EntityTypeKey): Field {
  return { key, kind: "entity", value: "", refType };
}

// Colours and icons are picked from fixed sets (the client maps them to CSS and lucide icons).
export const TYPE_COLORS = [
  "violet",
  "orange",
  "green",
  "blue",
  "pink",
  "teal",
  "amber",
  "red",
  "slate",
] as const;
export type TypeColor = (typeof TYPE_COLORS)[number];

export const TYPE_ICONS = [
  "user",
  "users",
  "calendar",
  "map-pin",
  "building",
  "castle",
  "flag",
  "crown",
  "shield",
  "sword",
  "gem",
  "package",
  "key",
  "scroll",
  "book",
  "sparkles",
  "paw-print",
  "ship",
  "car",
  "music",
  "lightbulb",
  "tag",
] as const;
export type TypeIconName = (typeof TYPE_ICONS)[number];

/** An entity type as the API returns it. `fields` are the starting fields for new entities of the type. */
export type EntityTypeDefinition = {
  key: EntityTypeKey;
  label: string;
  plural: string;
  icon: TypeIconName;
  color: TypeColor;
  fields: Field[];
  sort: number;
};

/** Stories aren't in `entity_types`: they're built in, can't be linked with @, and can't be edited. */
export const STORY_TYPE: EntityTypeDefinition = {
  key: STORY,
  label: "Story",
  plural: "Stories",
  icon: "book",
  color: "slate",
  fields: [],
  sort: -1,
};

/** What every new project starts with. */
export const DEFAULT_TYPES: EntityTypeDefinition[] = [
  {
    key: "character",
    label: "Character",
    plural: "Characters",
    icon: "user",
    color: "violet",
    fields: [textField("age"), textField("occupation"), linkField("location", "place")],
    sort: 0,
  },
  {
    key: "event",
    label: "Event",
    plural: "Events",
    icon: "calendar",
    color: "orange",
    fields: [textField("date"), linkField("location", "place")],
    sort: 1,
  },
  {
    key: "place",
    label: "Place",
    plural: "Places",
    icon: "map-pin",
    color: "green",
    fields: [textField("foundingDate"), textField("region")],
    sort: 2,
  },
];

/** Fresh copies of a type's starting fields. */
export function startingFieldsFor(
  typeDefinition: Pick<EntityTypeDefinition, "fields"> | undefined,
): Field[] {
  if (!typeDefinition) {
    return [];
  }
  return typeDefinition.fields.map((field) => ({ ...field }));
}

/** A key for a new type: "Secret Society" -> "secretsociety", made unique among `taken`. */
export function typeKeyFor(label: string, taken: Iterable<string>) {
  const usedKeys = new Set([STORY, ...taken]);

  let baseKey = label
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 30);
  if (baseKey === "") {
    baseKey = "type";
  }

  let key = baseKey;
  let suffix = 2;
  while (usedKeys.has(key)) {
    key = `${baseKey}${suffix}`;
    suffix += 1;
  }
  return key;
}

/** A trimmed, length-limited string, or undefined if the value isn't a non-empty string. */
function cleanString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return undefined;
  }
  return trimmed.slice(0, maxLength);
}

export type TypePatch = Partial<
  Pick<EntityTypeDefinition, "label" | "plural" | "icon" | "color" | "fields">
>;

/** Clean a type's editable properties from a request body. Missing/invalid ones are left out. */
export function sanitizeTypePatch(input: unknown, typeKeys: Set<string>): TypePatch {
  let rawPatch: Record<string, unknown> = {};
  if (typeof input === "object" && input !== null) {
    rawPatch = input as Record<string, unknown>;
  }

  const patch: TypePatch = {};

  const label = cleanString(rawPatch.label, 40);
  if (label) {
    patch.label = label;
  }

  const plural = cleanString(rawPatch.plural, 40);
  if (plural) {
    patch.plural = plural;
  }

  const icon = rawPatch.icon as TypeIconName;
  if (TYPE_ICONS.includes(icon)) {
    patch.icon = icon;
  }

  const color = rawPatch.color as TypeColor;
  if (TYPE_COLORS.includes(color)) {
    patch.color = color;
  }

  // Starting fields can carry default text, but never a link to a particular entity.
  if (rawPatch.fields !== undefined) {
    const cleanFields = sanitizeFields(rawPatch.fields, typeKeys);
    patch.fields = cleanFields.map((field) => {
      if (field.kind === "entity") {
        return { ...field, value: "" };
      }
      return field;
    });
  }

  return patch;
}

export const FIELD_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const RESERVED_KEYS = ["name"]; // `Entity.name` always resolves to the entity's name

/** Strip a typed key down to a valid identifier: "founding date" -> "foundingdate". */
export function cleanKey(rawKey: string) {
  return rawKey.replace(/[^A-Za-z0-9_]/g, "").replace(/^[0-9]+/, "");
}

/** How an entity is referenced in plain text: "Sex Man" -> "sexman". */
export function handleFor(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9_]/g, "");
}

/**
 * Clean up a list of fields that came from outside (e.g. a request body) so it's safe to store.
 * Anything that isn't a valid field is dropped.
 */
export function sanitizeFields(input: unknown, typeKeys?: Set<string>): Field[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const sanitized: Field[] = [];
  const seenKeys = new Set<string>();

  for (const rawField of input) {
    const isObject = typeof rawField === "object" && rawField !== null;
    if (!isObject) {
      continue; // skip junk like null, numbers, strings
    }

    // a Partial<Field> can have all, none or some of the parts of a Field
    const field = rawField as Partial<Field>;
    const key = field.key;
    if (!isUsableKey(key, seenKeys)) {
      continue;
    }

    seenKeys.add(key);
    sanitized.push(cleanFieldFrom(key, field, typeKeys));
  }

  return sanitized;
}

/** A string that's a valid identifier, isn't reserved, and isn't already used in this list. */
function isUsableKey(key: unknown, seenKeys: Set<string>): key is string {
  if (typeof key !== "string") {
    return false;
  }
  const keyIsValidIdentifier = FIELD_KEY_PATTERN.test(key);
  if (!keyIsValidIdentifier) {
    return false; // e.g. "founding date" or "1st"
  }
  const keyAlreadySeen = seenKeys.has(key);
  const keyIsReserved = RESERVED_KEYS.includes(key);
  return !keyAlreadySeen && !keyIsReserved;
}

/** A field with only valid parts: kind, value, and for link fields `multi` and `refType`. */
function cleanFieldFrom(key: string, field: Partial<Field>, typeKeys: Set<string> | undefined) {
  // anything that isn't "entity" becomes "text"
  let kind: FieldKind = "text";
  if (field.kind === "entity") {
    kind = "entity";
  }

  // anything that isn't a string becomes empty
  let value = "";
  if (typeof field.value === "string") {
    value = field.value;
  }

  let cleanField: Field = { key, kind, value };
  if (kind !== "entity") {
    return cleanField;
  }

  // multi-link fields: keep the flag, and tidy the id list
  if (field.multi === true) {
    cleanField.multi = true;
  }
  cleanField = withLinkIds(cleanField, value.split(","));

  // only keep refType if it names one of the project's types (or looks like a type key, when we
  // weren't told which types exist)
  const refType = field.refType;
  if (isValidRefType(refType, typeKeys)) {
    cleanField.refType = refType;
  }
  return cleanField;
}

function isValidRefType(refType: unknown, typeKeys: Set<string> | undefined): refType is string {
  if (typeof refType !== "string") {
    return false;
  }
  if (refType === STORY) {
    return false;
  }
  if (typeKeys) {
    return typeKeys.has(refType);
  }
  return /^[a-z0-9]{1,40}$/.test(refType);
}
