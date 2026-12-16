import type { ReportKind } from "@/lib/orders-db";
import { REPORTS } from "./reports-config";

// the reports, grouped by what they're about; a report not named here goes under More
export const REPORT_GROUPS: [string, string[]][] = [
  ["Sales", ["products", "daily", "hourly", "hourly_groups", "items", "worst_sellers", "channels", "places"]],
  ["Customers", ["customers", "new_customers", "marketing"]],
  ["Money and GST", ["finance", "gst", "refunds", "returns", "return_reasons"]],
  ["Stock and delivery", ["stock", "couriers", "late"]],
  ["Website", ["product_funnel", "exit_pages"]],
  ["Till", ["pay_types", "pay_users", "pay_customers", "users", "till_refunds", "unpaid", "collected", "floats", "cash_moves", "voids", "discounts", "item_discounts"]],
];
export function groupedReports() {
  const named = new Set(REPORT_GROUPS.flatMap(([, ids]) => ids));
  const groups = REPORT_GROUPS.map(([g, ids]) => [g, ids.map((id) => REPORTS.find((r) => r.id === id)).filter(Boolean) as typeof REPORTS] as const);
  const rest = REPORTS.filter((r) => !named.has(r.id));
  return rest.length ? [...groups, ["More", rest] as const] : groups;
}
// the report is in the address (?r=gst), so a link or a bookmark opens it
export const reportFromUrl = (r: string | null): ReportKind => {
  return (REPORTS.find((x) => x.id === r)?.id ?? "products") as ReportKind;
};
export function reportToUrl(k: ReportKind) {
  const u = new URLSearchParams(window.location.search);
  u.set("r", k);
  window.history.replaceState(null, "", `${window.location.pathname}?${u}`);
}

