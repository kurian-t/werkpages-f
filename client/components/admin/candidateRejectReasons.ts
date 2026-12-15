import { reasonOptions } from "@/components/ModerationReasonControl";

/**
 * Why a reconstructed person is being rejected.
 *
 * Here rather than in either screen because BOTH show this decision: the card in the queue and
 * the detail panel inside it. Two copies of the sentences is how one of them comes to promise a
 * consequence the other does not.
 *
 * The keys are the product's shared four. The sentences are this surface's, because what is being
 * rejected is a person assembled out of searches rather than something somebody submitted. None
 * of the four costs anybody anything here: a candidate has no account attached to it. See
 * ManagerDiscoveryService.adminDismiss for why that is a decision and not an omission.
 */
export const CANDIDATE_REJECT_REASONS = reasonOptions(
  {
    junk:       "Junk / not a real person",
    duplicate:  "Already on the site",
    correction: "Reconstructed wrongly",
    other:      "Other",
  },
  "Recorded as junk. Nobody is penalised: a candidate has no submitter.",
  "Recorded, and nobody is penalised.",
);
