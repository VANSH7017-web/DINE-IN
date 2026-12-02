export function formatMoney(amount: number, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(0)}`;
  }
}

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

// Local storage helpers used to remember an active dining session on the
// customer's phone (so refreshing the page doesn't start a new visit).
const SESSION_KEY = "qr_dining_session";
const VERIFIED_KEY = "qr_session_verified";

export function saveLocalSession(tableId: string, sessionId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${SESSION_KEY}:${tableId}`, sessionId);
}

export function getLocalSession(tableId: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(`${SESSION_KEY}:${tableId}`);
}

export function clearLocalSession(tableId: string) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(`${SESSION_KEY}:${tableId}`);
}

export function saveLocalVerified(sessionId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${VERIFIED_KEY}:${sessionId}`, "true");
}

export function isLocalVerified(sessionId: string): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(`${VERIFIED_KEY}:${sessionId}`) === "true";
}

export function clearLocalVerified(sessionId: string) {
  if (typeof window === "undefined") return;
  localStorage.removeItem(`${VERIFIED_KEY}:${sessionId}`);
}

