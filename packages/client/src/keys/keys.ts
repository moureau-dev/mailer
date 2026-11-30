import type { ApiKey } from "../api.ts";

/** The longest name a key may have. */
export const MAX_NAME_LENGTH = 64;

/** Why a name cannot be used, or null. */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return "Give the key a name.";
  if (trimmed.length > MAX_NAME_LENGTH) return `A name can be at most ${MAX_NAME_LENGTH} characters.`;
  return null;
}

/** A key's prefix as the list shows it: the prefix and an ellipsis. */
export function maskedPrefix(key: Pick<ApiKey, "prefix">): string {
  return `${key.prefix}…`;
}

/** The list with a new key first. */
export function withCreated({ keys, key }: { keys: ApiKey[]; key: ApiKey }): ApiKey[] {
  return [key, ...keys];
}

/** The list with one key replaced, keeping its place. */
export function withReplaced({ keys, key }: { keys: ApiKey[]; key: ApiKey }): ApiKey[] {
  const index = keys.findIndex((entry) => entry.id === key.id);
  if (index === -1) return keys;
  return keys.map((entry, position) => (position === index ? key : entry));
}

/** The list without one key. */
export function withoutKey({ keys, id }: { keys: ApiKey[]; id: string }): ApiKey[] {
  return keys.filter((entry) => entry.id !== id);
}

/** The secret panel: which key it is for, how it came to be, and the secret itself. */
export interface Revealed {
  /** The id of the key the secret belongs to. */
  keyId: string;
  /** The name of the key the secret belongs to. */
  name: string;
  /** Whether the key was created or rotated. */
  reason: "created" | "rotated";
  /** The secret, held only until the panel is dismissed. */
  secret: string;
}

/** The panel's heading. */
export function revealedHeading(revealed: Pick<Revealed, "name" | "reason">): string {
  return revealed.reason === "created" ? `New key: ${revealed.name}` : `Rotated key: ${revealed.name}`;
}

/** The panel after a key was deleted: gone when it was showing that key, unchanged otherwise. */
export function afterDelete({ revealed, id }: { revealed: Revealed | null; id: string }): Revealed | null {
  if (revealed === null || revealed.keyId !== id) return revealed;
  return null;
}
