// A failure in shop words. The database's own sentences ("duplicate key value
// violates unique constraint…", "PGRST202", "Failed to fetch") mean nothing to
// the person at the counter: say what happened and what to do next. A message
// already written for people (ours, or a database rule's own sentence) is
// kept as it is.
const RULES: [RegExp, string][] = [
  [/failed to fetch|networkerror|network request failed|load failed|fetch failed|timed? ?out/i, "Couldn't reach the shop's server. Check the internet connection and try again."],
  [/jwt|refresh token|not authenticated|auth session missing|invalid claim/i, "You've been signed out. Sign in again, then try once more."],
  [/permission denied|row-level security|violates row level|insufficient_privilege|\b42501\b|not allowed/i, "Your account isn't allowed to do that. Ask the owner if you need it."],
  [/duplicate key|already exists|unique constraint|\b23505\b/i, "That's already taken. Use a different name or address."],
  [/foreign key|\b23503\b/i, "It's still used somewhere else, so it can't be changed or removed yet."],
  [/not-null|null value in column|check constraint|\b23502\b|\b23514\b|invalid input syntax|\b22P02\b/i, "Something on the form isn't filled in right. Check it and try again."],
  [/PGRST\d+|schema cache|could not find the (function|table|column)|does not exist|NEEDS_\d+|database update \d+/i, "This part of the admin needs an update to the shop's database. Ask whoever looks after the site."],
];

// looks like something a program wrote, not a person
const TECHNICAL = /[{}<>]|\b[a-z]+_[a-z_]+\b|\b(sql|rpc|null|undefined|uuid|constraint|relation|column|schema|exception|stack|TypeError|ReferenceError)\b/i;

export function plainError(e: unknown, fallback = "That didn't go through. Try again."): string {
  const msg =
    typeof e === "string" ? e : e && typeof e === "object" && "message" in e && typeof (e as { message: unknown }).message === "string" ? (e as { message: string }).message : "";
  const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code ?? "") : "";
  const text = `${msg} ${code}`.trim();
  if (!text) return fallback;
  for (const [re, said] of RULES) if (re.test(text)) return said;
  if (TECHNICAL.test(msg)) return fallback;
  return msg;
}
