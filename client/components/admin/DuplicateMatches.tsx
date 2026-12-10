import { ReactNode } from "react";

/**
 * "THIS MAY ALREADY EXIST", written once and used by every row of the review queue.
 *
 * The submissions queue has said this for a long time and says it well: the profile named, what it
 * is called, where it is, how many ratings it already carries, how far its spelling is from this
 * one, a link that opens it in a new tab, and an action. When people reconstructed from searches
 * joined the same queue the instruction was explicit - "if the manager ALSO is already live we
 * should CONTINUE to say that on the consolidated panel THE EXACT SAME WAY WE DO TODAY, NO CHANGE
 * TO THAT" - so this is the same markup, lifted out, rather than a second panel that drifts.
 *
 * Only the ACTION differs between the two callers, which is why it is a render prop: a submission
 * can be merged into the live profile because it carries ratings of its own, while a candidate is
 * closed against it, having none.
 */
export interface DuplicateMatch {
  id: number;
  name: string;
  title?: string | null;
  company?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  reviewsCount?: number | null;
  nameDistance?: number | null;
  approvalStatus?: string | null;
}

export function DuplicateMatches({
  matches, testId = "duplicate-candidate", renderActions, renderExtra,
}: {
  matches: DuplicateMatch[];
  testId?: string;
  renderActions: (match: DuplicateMatch) => ReactNode;
  renderExtra?: (match: DuplicateMatch) => ReactNode;
}) {
  if (!matches || matches.length === 0) return null;
  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/20">
      <p className="mb-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
        This may already exist
      </p>
      <div className="space-y-2">
        {matches.map((c) => (
          <div key={c.id} data-testid={testId}
               className="rounded-md border border-border bg-background p-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[c.title, c.company].filter(Boolean).join(" at ")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[c.city, c.state, c.country].filter(Boolean).join(", ") || "No location set"}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {c.reviewsCount ?? 0} rating{(c.reviewsCount ?? 0) === 1 ? "" : "s"}
                  {" · "}
                  {/* Said plainly, because "similar" and "identical" are a different decision
                      and the distance is already known. */}
                  {c.nameDistance === 0
                    ? "same spelling"
                    : `${c.nameDistance} character${c.nameDistance === 1 ? "" : "s"} different`}
                  {c.approvalStatus === "ghost" ? " · auto-created" : ""}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                {/*
                  A NEW TAB, deliberately. Opening it in place would lose the queue, which is the
                  navigation this whole block exists to remove.

                  BY ID, NOT BY SLUG. /manager/:id is the LEGACY NUMERIC-ID route: it fetches the
                  by-id endpoint, and a slug in that position asks for a manager whose id is a
                  word, so every match that had a slug opened "Manager not found". The id route
                  redirects to the canonical slug URL itself once the page holds the record.
                */}
                <a
                  href={`/manager/${c.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`${testId}-open`}
                  className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-accent/10"
                >
                  Open profile
                </a>
                {renderActions(c)}
              </div>
            </div>
            {renderExtra?.(c)}
          </div>
        ))}
      </div>
    </div>
  );
}
