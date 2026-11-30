/** An API key as it is shown: never its secret, never its hash. */
export interface ApiKey {
  id: string;
  name: string;
  /** The first characters of the secret, enough to tell keys apart. */
  prefix: string;
  createdBy: string;
  createdAt: number;
  rotatedAt: number | null;
  lastUsedAt: number | null;
}

/** An API key as the database holds it. */
export interface ApiKeyRecord extends ApiKey {
  /** SHA-256 of the secret, in hex. */
  hash: string;
}

/** A key together with its secret, which exists only at creation and rotation. */
export interface IssuedApiKey {
  key: ApiKey;
  secret: string;
}

/** What every API key secret starts with. */
export const API_KEY_PREFIX = "mlr_";
