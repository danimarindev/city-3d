/** localStorage key holding the visitor's analytics choice. Not a cookie. */
export const CONSENT_KEY = "cookie-consent";
const CONSENT_EVENT = "cookie-consent-change";

export type Consent = "granted" | "denied";
/** `pending` only exists on the server, before the browser can be read. */
export type ConsentState = Consent | "pending" | null;

function isConsent(value: string | null): value is Consent {
  return value === "granted" || value === "denied";
}

/** Browsers that block site data throw on any use of localStorage: the choice then lasts for the page. */
const unsaved = new Map<string, string>();

export function readStored(key: string): string | null {
  try {
    return unsaved.get(key) ?? window.localStorage.getItem(key);
  } catch {
    return unsaved.get(key) ?? null;
  }
}

export function store(key: string, value: string | null) {
  unsaved.delete(key);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    if (value !== null) unsaved.set(key, value);
    // A full storage can still forget: an old "yes" must not come back after a "no".
    try {
      window.localStorage.removeItem(key);
    } catch {}
  }
}

export function getConsentSnapshot(): ConsentState {
  const stored = readStored(CONSENT_KEY);
  return isConsent(stored) ? stored : null;
}

export function getConsentServerSnapshot(): ConsentState {
  return "pending";
}

export function subscribeConsent(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CONSENT_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CONSENT_EVENT, onStoreChange);
  };
}

/** Removes Google Analytics cookies (_ga, _ga_<id>) on every parent domain they may live on. */
function clearAnalyticsCookies() {
  const names = document.cookie
    .split(";")
    .map((c) => c.split("=")[0].trim())
    .filter((name) => name === "_ga" || name.startsWith("_ga_") || name === "_gid");
  if (!names.length) return;
  const parts = location.hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`; domain=.${parts.slice(i).join(".")}`);
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
    }
  }
}

export function setConsent(next: Consent) {
  const wasGranted = getConsentSnapshot() === "granted";
  store(CONSENT_KEY, next);
  window.dispatchEvent(new Event(CONSENT_EVENT));
  if (next === "denied") {
    clearAnalyticsCookies();
    // GTM can't be unloaded once it ran: reload so the page continues without it.
    if (wasGranted) location.reload();
  }
}
