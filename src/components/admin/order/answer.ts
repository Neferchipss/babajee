import { toast } from "@/components/admin/Toaster";
import { refundOrder, type Order, type OrderRequest } from "@/lib/orders-db";

// A refund followed by a second save (closing the customer's request, noting
// that the parcel came back). Once the refund is in, a failure of the second
// save must not leave the refund form open to be pressed again (a second
// refund), so it doesn't fail the whole thing: it says what is still to do.
// Only the refund itself can throw. False: the second save is still to do, so
// the screen doesn't also say it all went through.
export async function refundThen(orderId: string, refund: Parameters<typeof refundOrder>[1], after: (() => Promise<unknown>) | null, leftToDo: string): Promise<boolean> {
  await refundOrder(orderId, refund);
  if (!after) return true;
  try {
    await after();
    return true;
  } catch {
    toast(`The refund is saved: don't refund again. ${leftToDo}`, { tone: "bad" });
    return false;
  }
}
export const CLOSE_IT = "The customer's request is still open: press Close the request on the order.";

// What was refunded after the customer asked: the request was probably met,
// and only needs closing.
export const refundedSince = (o: Order, r: OrderRequest) =>
  (o.order_refunds ?? []).filter((x) => !!x.created_at && Date.parse(x.created_at) >= Date.parse(r.created_at)).reduce((n, x) => n + Number(x.amount), 0);
