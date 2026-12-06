import { useEffect, useState } from "react";
import axios from "axios";
import API_BASE from "@/lib/api";

/**
 * The "AI processing" switch.
 *
 * <p>Reads and writes GET/PUT /api/admin/moderation/ai-processing, which is admin-only on BOTH
 * verbs. This control is a convenience, not the gate: the backend refuses a paused call at the
 * provider boundary and refuses to reserve budget for one, so hiding or disabling the switch here
 * protects nothing on its own and is not relied upon.
 */
export function AiProcessingToggle() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [changedAt, setChangedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/api/admin/moderation/ai-processing`);
      /*
        UNAVAILABLE IS NOT "ON". When the backend cannot read the setting it says so, and paid
        calls are blocked until it can. Rendering that as a cheerful ON would tell an operator
        their instruction is in force when nothing can vouch for it.
      */
      setAvailable(data?.available !== false);
      setEnabled(data?.available === false ? null : Boolean(data?.enabled));
      setChangedAt(data?.changedAt ?? null);
      setError(data?.available === false ? (data?.reason ?? "Setting unavailable.") : null);
    } catch (err: any) {
      setError(err?.response?.data?.message ?? "Could not read the setting.");
    }
  };

  useEffect(() => { load(); }, []);

  const toggle = async () => {
    if (enabled === null || saving) return;
    const next = !enabled;
    setSaving(true);
    try {
      const { data } = await axios.put(`${API_BASE}/api/admin/moderation/ai-processing`, {
        enabled: next,
      });
      setAvailable(data?.available !== false);
      setEnabled(data?.available === false ? null : Boolean(data?.enabled));
      setChangedAt(data?.changedAt ?? null);
      setError(null);
    } catch (err: any) {
      /*
        A FAILED SAVE LEAVES THE DISPLAY ALONE. `enabled` is deliberately not touched here: showing
        the value the operator asked for, when the server refused it, would report a pause that is
        not in force. The server's own reason is shown rather than a generic one, because a 403
        here means this account is not an admin and "that did not work" would hide it.
      */
      setError(err?.response?.data?.message ?? err?.response?.data?.error
               ?? "Could not change the setting.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor="ai-processing" className="font-medium text-sm">
            AI processing
          </label>
          <p className="text-sm text-muted-foreground mt-1">
            Allow paid AI research and verification. Turning this off pauses new AI requests;
            searches are still collected. Requests already in progress may finish.
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Covers manager research, identity resolution and duplicate evaluation. Company industry
            classification is separate and is not controlled here. Other backend instances may take
            up to five seconds to observe a change.
          </p>
          {available === false && (
            <p className="text-xs text-destructive mt-1">
              Setting unavailable, so paid AI requests are blocked until it can be read.
            </p>
          )}
          {changedAt && (
            <p className="text-xs text-muted-foreground mt-1">
              Last changed {new Date(changedAt).toLocaleString()}
            </p>
          )}
          {error && <p className="text-xs text-destructive mt-1">{error}</p>}
        </div>
        <button
          id="ai-processing"
          type="button"
          role="switch"
          aria-checked={enabled === true}
          aria-label="AI processing"
          /* Unknown is not a state anybody may toggle FROM: there is nothing to toggle. */
          disabled={enabled === null || available === false || saving}
          onClick={toggle}
          className={`shrink-0 relative inline-flex h-6 w-11 items-center rounded-full transition-colors
                      disabled:opacity-50 ${enabled === true ? "bg-primary" : "bg-muted"}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                        ${enabled === true ? "translate-x-6" : "translate-x-1"}`}
          />
        </button>
      </div>
    </div>
  );
}
