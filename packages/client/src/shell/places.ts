/** The sections the navigation shows. */
export type Tab = "templates" | "emails" | "images" | "keys" | "settings";

/** The tabs in the order the navigation shows them. */
export const TABS: readonly Tab[] = ["templates", "emails", "images", "keys", "settings"];

/** Where in the app a visitor is. */
export type Place =
  | { kind: "auth" }
  | { kind: "logout" }
  | { kind: "templates" }
  | { kind: "template-new" }
  | { kind: "template"; id: string }
  | { kind: "emails" }
  | { kind: "email"; id: string }
  | { kind: "images" }
  | { kind: "keys" }
  | { kind: "settings" };

/** The sign-in screen of the app. */
export const AUTH_PATH = "/app/auth";
/** Signs the visitor out and returns to the landing page. */
export const LOGOUT_PATH = "/app/auth/logout";
/** The page shown when the invite list refuses an account. */
export const NOT_INVITED_PATH = "/not-invited";

const APP_ROOT = "/app";
const NEXT_KEY = "mailer.next";

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The place an address names. Anything unknown under /app is the templates list. */
export function parsePlace(pathname: string): Place {
  const path = pathname.replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (path === AUTH_PATH) return { kind: "auth" };
  if (path === LOGOUT_PATH) return { kind: "logout" };
  if (path === `${APP_ROOT}/templates/new`) return { kind: "template-new" };
  if (path === `${APP_ROOT}/templates`) return { kind: "templates" };
  if (path.startsWith(`${APP_ROOT}/templates/`)) {
    return { kind: "template", id: decoded(path.slice(`${APP_ROOT}/templates/`.length)) };
  }
  if (path === `${APP_ROOT}/emails`) return { kind: "emails" };
  if (path.startsWith(`${APP_ROOT}/emails/`)) {
    return { kind: "email", id: decoded(path.slice(`${APP_ROOT}/emails/`.length)) };
  }
  if (path === `${APP_ROOT}/images`) return { kind: "images" };
  if (path === `${APP_ROOT}/keys`) return { kind: "keys" };
  if (path === `${APP_ROOT}/settings`) return { kind: "settings" };
  return { kind: "templates" };
}

/** The address of a place. */
export function placePath(place: Place): string {
  switch (place.kind) {
    case "auth":
      return AUTH_PATH;
    case "logout":
      return LOGOUT_PATH;
    case "templates":
      return `${APP_ROOT}/templates`;
    case "template-new":
      return `${APP_ROOT}/templates/new`;
    case "template":
      return `${APP_ROOT}/templates/${encodeURIComponent(place.id)}`;
    case "emails":
      return `${APP_ROOT}/emails`;
    case "email":
      return `${APP_ROOT}/emails/${encodeURIComponent(place.id)}`;
    case "images":
      return `${APP_ROOT}/images`;
    case "keys":
      return `${APP_ROOT}/keys`;
    case "settings":
      return `${APP_ROOT}/settings`;
  }
}

/** The tab a place belongs to, or null for the sign-in screens. */
export function tabOf(place: Place): Tab | null {
  switch (place.kind) {
    case "templates":
    case "template-new":
    case "template":
      return "templates";
    case "emails":
    case "email":
      return "emails";
    case "images":
      return "images";
    case "keys":
      return "keys";
    case "settings":
      return "settings";
    case "auth":
    case "logout":
      return null;
  }
}

/** The first place of a tab. */
export function tabPlace(tab: Tab): Place {
  switch (tab) {
    case "templates":
      return { kind: "templates" };
    case "emails":
      return { kind: "emails" };
    case "images":
      return { kind: "images" };
    case "keys":
      return { kind: "keys" };
    case "settings":
      return { kind: "settings" };
  }
}

/** Whether an address is the sign-in screen or the way out. */
export function isAuthPath(pathname: string): boolean {
  return pathname === AUTH_PATH || pathname.startsWith(`${AUTH_PATH}/`);
}

/** A place in the app to go to after signing in, or /app/templates for anything that is not one. */
export function safeNext(value: string | null): string {
  if (!value || !/^\/app([/?#]|$)/.test(value)) return `${APP_ROOT}/templates`;
  const pathname = value.split(/[?#]/)[0] ?? "";
  return isAuthPath(pathname) ? `${APP_ROOT}/templates` : value;
}

/** Keeps where a signed-out visitor was headed, for after they sign in. */
export function rememberNext(address: string): void {
  try {
    sessionStorage.setItem(NEXT_KEY, address);
  } catch {
    // Without storage the visitor lands on the templates list after signing in.
  }
}

/** Where to go after signing in, forgotten once read. */
export function takeNext(): string {
  try {
    const value = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return safeNext(value);
  } catch {
    return `${APP_ROOT}/templates`;
  }
}
