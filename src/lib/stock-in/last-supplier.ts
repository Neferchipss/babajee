// The supplier of the last bill posted on this device: a new bill starts
// with it chosen, since most bills come from the same few suppliers.
const KEY = "babajee.lastSupplier";

export function lastSupplier(): string {
  try {
    return typeof window === "undefined" ? "" : (window.localStorage.getItem(KEY) ?? "");
  } catch {
    return "";
  }
}

export function rememberSupplier(id: string | null) {
  try {
    if (id) window.localStorage.setItem(KEY, id);
  } catch {
    // private mode or storage full: the next bill just starts blank
  }
}
