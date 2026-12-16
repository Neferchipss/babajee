import { getCounterSettings } from "./counter";
import { db } from "./orders/core";

// The shop's ways to pay (store_settings.payment_methods), saved together with
// the till's own copy: a rename renames it in the till's shorter list and, if
// it's the till's cash payment, there too; a removal takes it out of the
// till's list. Removing the till's cash payment is refused with what to do
// instead, so the till never points at a way to pay that's gone.
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function savePaymentTypes(next: string[], change?: { was: string; now: string | null }): Promise<string> {
  if (!next.length) throw new Error("Keep at least one way to pay: Mark paid and the till need one.");
  const c = change ? await getCounterSettings() : null;
  const patch: Record<string, unknown> = { payment_methods: next };
  let also = "";
  if (c && change) {
    const { was, now } = change;
    if (now === null) {
      if (same(c.cashMethod, was)) throw new Error(`${was} is the till's cash payment (what goes in the cash drawer). Pick another one as the cash payment in Settings › Counter first, then remove it.`);
      if (c.methods.some((m) => same(m, was))) {
        patch.counter_methods = c.methods.filter((m) => !same(m, was));
        also = " It's off the till's list too.";
      }
    } else {
      if (c.methods.some((m) => same(m, was))) {
        patch.counter_methods = c.methods.map((m) => (same(m, was) ? now : m));
        also = " The till's list has the new name too.";
      }
      if (same(c.cashMethod, was)) {
        patch.counter_cash_method = now;
        also = " The till uses the new name for cash too.";
      }
    }
  }
  const { error } = await (await db()).from("store_settings").update(patch).eq("id", 1);
  if (error) throw error;
  return also;
}
