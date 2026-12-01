import { useState, useEffect, useRef } from "react";
import { useAnchoredPosition } from "@/lib/anchoredDropdown";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import API_BASE from "@/lib/api";
import { logoDevUrlForDomain, logoDevUrl } from "@/lib/logo";
import { CompanyLogoImg } from "@/components/ManagerCard";

interface Suggestion {
  /** A Brandfetch icon the server already resolved for this domain, when it has one. */
  brandfetchIconUrl?: string;
  name: string;
  /**
   * The company's identity. Absent for a suggestion that has no companies row yet, and absent
   * entirely from the Clearbit-proxied results, which are external names we have never stored.
   */
  id?: number;
  /** The company's address. Absent for external names and for rows that predate slugs. */
  slug?: string;
  domain?: string;   // present when sourced from Clearbit proxy
  logoUrl?: string;  // present when sourced from DB fallback
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSuggestionSelect?: (name: string, logoUrl: string | undefined) => void;
  /**
   * The selected company's ID, or undefined when the text no longer corresponds to a selection.
   *
   * Kept as its own callback rather than folded into onSuggestionSelect because the *clearing*
   * matters as much as the setting. Pick "Crumbl" (id 42), then type two more characters, and a
   * parent holding a stale 42 would file the manager under the wrong company - a silent
   * mis-attribution that looks exactly like correct behaviour. Fired with undefined on every
   * manual edit and on clear, so the ID cannot outlive the text it belongs to.
   */
  onCompanyIdChange?: (id: number | undefined) => void;
  /**
   * The whole chosen suggestion, for callers that need more than a name and an id.
   *
   * Additive rather than a wider onSuggestionSelect, so the existing call sites keep the
   * signature they were written against. Fired only on an actual pick - a caller that needs a
   * company to exist can treat "never fired" as "nothing was selected".
   */
  onSuggestionPicked?: (s: { id?: number; name: string; slug?: string; logoUrl?: string;
                           domain?: string; brandfetchIconUrl?: string }) => void;
  /**
   * The identity of the company ALREADY in this field, when the caller knows it.
   *
   * An edit form opens with a company already chosen, and until something is picked this
   * component knows only a name - so it fell back to a domain guessed from that name, which
   * logo.dev cannot serve while its quota is spent and which is the wrong company anyway.
   * Given the real domain, the field shows the real logo the moment it opens.
   */
  initialDomain?: string | null;
  initialBrandfetchIconUrl?: string | null;
  /**
   * A logo already resolved for the value in this field, used when no domain is known.
   *
   * The mark inside the field was derived from a DOMAIN and nothing else, so a caller holding a
   * real logo URL - the one the collapsed card was already showing - had no way to hand it over.
   * Opening the editor therefore replaced a correct logo with a guess from the name, and
   * "Meta Blueprint" guesses metablueprint.com while the real one is facebookblueprint.com.
   * Staleness is the caller's to decide: CompanyField only passes a logo it has already checked
   * belongs to the current value.
   */
  logoUrl?: string;
  onClear?: () => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  name?: string;
  /** So a <label htmlFor> can name this field. */
  id?: string;
}


/**
 * The logo to show beside a suggestion.
 *
 * <p>logo.dev first, as everywhere else. But a suggestion may also carry a Brandfetch icon the
 * server already resolved for that domain - and when logo.dev's monthly quota is exhausted that
 * is the only thing standing between this dropdown and a column of blanks, which is exactly what
 * it became. Both are passed on so the image can fall from one to the other.
 */
function suggestionLogoUrl(s: Suggestion): string | undefined {
  if (s.domain) return logoDevUrlForDomain(s.domain);
  return s.logoUrl;
}

export function CompanyAutocomplete({ value, onChange, onSuggestionSelect, onCompanyIdChange, onSuggestionPicked, onClear, placeholder, className, autoFocus, name, id, initialDomain, initialBrandfetchIconUrl, logoUrl }: Props) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  /* The resolved Brandfetch icon for the picked company, so the field can show a
     real logo while logo.dev's monthly quota is exhausted. */
  const [selectedIcon, setSelectedIcon] = useState<string | null>(null);
  /** The value initialDomain arrived for, so a supplied logo cannot outlive the name it belongs to. */
  const suppliedFor = useRef<string | null>(initialDomain ? value : null);
  const lastSuppliedDomain = useRef(initialDomain);
  /*
    Whether the current value is mid-edit rather than a settled company name.

    It gates the logo below: resolving a mark for "Goo" on the way to "Google" would flicker a
    wrong logo at every keystroke, so nothing is shown until the value settles - either by picking
    a suggestion or by arriving already filled in.
  */
  const [typing, setTyping] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLUListElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const justSelectedRef = useRef(false);
  /*
    Whether this field has been edited by the person using it, as opposed to filled in by the
    parent.

    Set from the input's own change handler, so it is true before the effect that reads it runs.
    It replaces a first-render flag, which asked the same question by proxy - "is this the first
    effect run?" - on the reasoning that nobody can type before mount. True of a person; not true
    of the render cycle. A value set in one operation rather than key by key can land before the
    first effect flushes, and that run then read a freshly-entered company as a pre-filled one and
    refused to search it.
  */
  const touchedRef = useRef(false);

  // One shared implementation, so a list running off the edge of the screen is fixed for every
  // control that has one rather than for whichever was reported.
  const dropdownStyle = useAnchoredPosition(containerRef, open, [suggestions]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    // A non-empty value nobody has touched was put there by the parent. Searching it pops the
    // dropdown open over a field the reader has not been near, which is what a form pre-filled
    // from the URL used to do.
    //
    // This has to sit here rather than inside the debounce: an empty value returns early below,
    // so a guard further down would swallow the reader's first real keystroke instead.
    if (!touchedRef.current && value.trim().length > 0) {
      setOpen(false);
      return;
    }

    const trimmed = value.trim();
    if (trimmed.length < 1) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      if (justSelectedRef.current) {
        justSelectedRef.current = false;
        return;
      }
      try {
        const res = await fetch(
          `${API_BASE}/api/companies/suggest?query=${encodeURIComponent(trimmed)}`
        );
        if (!res.ok) return;
        const data: Suggestion[] = await res.json();
        const results = data.slice(0, 6);
        setSuggestions(results);
        /*
          Opened whenever there is something to show, and the create row IS something to show.

          This read `results.length > 0`, so a company nobody holds produced no dropdown at all -
          and "Not listed? Add ..." lives inside that dropdown. The one affordance for adding an
          unknown company was reachable only when the company was already known.
        */
        /*
          AND ONLY WHILE THE FIELD STILL HAS FOCUS.

          This runs 300ms after the last keystroke, by which time the person may have moved on. It
          opened regardless, so a list could appear over whatever they had moved to - and because
          the list is portalled it then floats there until something dismisses it.

          Observed as two open listboxes at once on the add-manager form: the company list, showing
          "Not listed? Add Acme Corp", on top of the location list. At phone width it covered the
          location suggestions and swallowed the click, so the suggestion was visible, enabled,
          stable, and unselectable. It needed the company request to land after focus had already
          left, which is why it only appeared under load and never in isolation.
        */
        const stillFocused = containerRef.current?.contains(document.activeElement);
        setOpen(stillFocused ? (results.length > 0 || trimmed.length >= 2) : false);
        setActiveIndex(-1);
      } catch {
        // suggest unavailable - free-text still works
      }
    }, 300);

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [value]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inContainer = containerRef.current?.contains(target);
      const inDropdown = dropdownRef.current?.contains(target);
      if (!inContainer && !inDropdown) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const select = (s: Suggestion) => {
    justSelectedRef.current = true;
    onChange(s.name);
    setSelectedDomain(s.domain ?? null);
    setTyping(false);
    // Undefined for an external (Clearbit) name or one with no companies row: the write path then
    // falls back to creating, which is correct, because there is nothing here to select.
    onCompanyIdChange?.(s.id);
    setOpen(false);
    setSuggestions([]);
    const logoUrl = suggestionLogoUrl(s);
    if (onSuggestionSelect) onSuggestionSelect(s.name, logoUrl);
    setSelectedIcon(s.brandfetchIconUrl ?? null);
    /* domain and the resolved icon travel with the pick - without them the
       collapsed card had nothing but a logo.dev URL that 429s. */
    onSuggestionPicked?.({ id: s.id, name: s.name, slug: s.slug, logoUrl,
                           domain: s.domain, brandfetchIconUrl: s.brandfetchIconUrl });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      select(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  // Creating a company becomes a deliberate choice rather than a side effect of typing.
  // Someone who means "Crumbl" and types "Crumbl Cookies" should see Crumbl offered first; the
  // create row is still there, one click away, so nothing is blocked - it just stops being the
  // default outcome of not recognising a name.
  const typed = value.trim();
  const exactMatch = suggestions.some(s => s.name.trim().toLowerCase() === typed.toLowerCase());
  /*
    No longer conditional on there being other suggestions. See the open condition above: gating
    this on `suggestions.length > 0` hid the create row for precisely the companies that need
    creating.
  */
  const showCreateRow = typed.length >= 2 && !exactMatch;

  const chooseCreate = () => {
    justSelectedRef.current = true;
    // No company row is being selected, so no identity travels with this. The write path creates.
    onCompanyIdChange?.(undefined);
    setSelectedDomain(null);
    setOpen(false);
    setSuggestions([]);
  };

  /*
    Offered whenever there is something to clear.

    It required the caller to pass onClear, and CompanyField never did - so on the add and edit
    forms there was no way to empty the field in one action at all, which is the other half of the
    report about a logo that could not be deleted. Emptying the text is the obvious default; a
    caller that needs to do more still passes its own handler.
  */
  const clearField = () => {
    setSelectedDomain(null);
    setSelectedIcon(null);
    onCompanyIdChange?.(undefined);
    if (onClear) onClear(); else onChange("");
  };
  const hasClearButton = value.length > 0;
  /*
    The logo inside the field.

    A picked suggestion carries a domain, which is the exact answer. Without one - the common case
    for a field that opened already filled in, such as editing a review you wrote months ago - it
    resolves from the company name instead, the same way every other surface on the site does. It
    used to render only for a picked suggestion, so a pre-filled company sat in a bare box while
    the identical name one form over showed its mark.

    A name that resolves to nothing simply hides the image, so a company logo.dev has never heard
    of costs nothing.
  */
  /*
    The domain to render from: the one just picked, else the one the caller already knew.
    A domain is never derived from the typed NAME - that guess renders a different company's
    logo, which is the whole reason identity is resolved rather than invented.
  */
  /*
    WHICH COMPANY THE SUPPLIED IDENTITY BELONGS TO.

    initialDomain arrives for the company the form OPENED with. Typing sets selectedDomain to null
    - typing invalidates the selection - and `??` then fell straight back to initialDomain, so the
    mark reverted to the PREVIOUS company instead of disappearing. Reported as a wrong logo that
    could not be deleted: the field could be emptied completely and the old logo stayed in it.

    So the value it arrived for is remembered, and the supplied identity is used only while the
    text still names that company. Recorded during render rather than in an effect, so a company
    that was already chosen shows its logo on the first paint instead of flickering in.
  */
  if (lastSuppliedDomain.current !== initialDomain) {
    lastSuppliedDomain.current = initialDomain;
    suppliedFor.current = initialDomain ? value : null;
  }
  const sameName = (a?: string | null, b?: string | null) =>
    (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const suppliedBelongsToValue = !!initialDomain && sameName(suppliedFor.current, value);

  const effectiveDomain = selectedDomain ?? (suppliedBelongsToValue ? initialDomain : null);
  const effectiveIcon   = selectedIcon   ?? (suppliedBelongsToValue ? initialBrandfetchIconUrl : null);
  /*
    A domain wins when we have one, because it is the company's own identity rather than a URL
    somebody passed us. Failing that, a logo the caller has already resolved for this exact value
    is far better than the name-guess the fallback would otherwise reach for.
  */
  const inputLogoUrl = effectiveDomain ? logoDevUrlForDomain(effectiveDomain) : (logoUrl ?? null);

  /*
    WHETHER THE FIELD SHOWS A MARK AT ALL, which is not the same question as whether we know a
    domain for it.

    This was gated on inputLogoUrl, so the mark appeared only when a domain was known: a pick made
    in this input, or one the caller threaded in. Opening an existing value for editing has
    neither - the input mounts fresh, nothing has been picked yet - so clicking "Edit company
    details" made the logo vanish from a field that had just been showing it. The collapsed card
    renders CompanyLogoImg with the NAME and lets it resolve, so the card had a mark and the input
    did not, for the same company, one click apart.

    Now a settled value is enough, and CompanyLogoImg does what it does on the card: logo.dev for
    a known domain, the resolved Brandfetch icon where we hold one, the company's initial where we
    hold neither. The `typing` guard is untouched and still does its job - nothing is resolved for
    "Goo" on the way to "Google", because a mark flickering at every keystroke is worse than no
    mark at all.
  */
  const settledName = value.trim().length > 1 && !typing;
  const showInputLogo = !!inputLogoUrl || settledName;

  const dropdown = open ? (
    <ul
      ref={dropdownRef}
      role="listbox"
      style={dropdownStyle}
      className="rounded-lg border border-border bg-background shadow-lg overflow-hidden"
    >
      {suggestions.map((s, i) => {
        const logo = suggestionLogoUrl(s);
        return (
          <li
            role="option"
            aria-selected={i === activeIndex}
            key={s.domain ?? s.name}
            onPointerDown={e => { e.preventDefault(); select(s); }}
            style={i === activeIndex ? { backgroundColor: '#d5cde0' } : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer text-sm transition-colors ${
              i === activeIndex ? "" : "hover:bg-[#d5cde0]"
            }`}
          >
            {/*
              The shared logo component, not a bare <img>. This row used to hide the image on
              error, so when logo.dev's monthly quota ran out the dropdown showed a column of
              nameless blanks. Going through CompanyLogoImg means it falls to a resolved
              Brandfetch icon where we have one, and to the company's initial where we do not.
            */}
            <CompanyLogoImg
              company={s.name}
              logoUrl={logo}
              from={s}
              sizeClass="h-5 w-5 rounded"
              eager
            />
            <span className="truncate text-foreground">{s.name}</span>
            {s.domain && (
              <span className="ml-auto text-xs text-muted-foreground shrink-0">{s.domain}</span>
            )}
          </li>
        );
      })}
      {showCreateRow && (
        <li
          role="option"
          aria-selected={false}
          onPointerDown={e => { e.preventDefault(); chooseCreate(); }}
          className="flex items-start gap-2 border-t border-border px-3 py-2 cursor-pointer text-sm text-muted-foreground transition-colors hover:bg-[#d5cde0] hover:text-foreground"
        >
          <span className="text-base leading-none shrink-0">+</span>
          {/* Wraps rather than truncates: the whole point of this row is to show the user the
              exact name they are about to create, and "Crum..." does not do that. */}
          <span className="min-w-0 break-words">Not listed? Add <span className="font-medium text-foreground">{typed}</span></span>
        </li>
      )}
    </ul>
  ) : null;

  return (
    <div ref={containerRef} className="relative">
      {showInputLogo && (
        /*
          The shared chain, not a bare <img>. This hid itself on error, so when logo.dev's
          monthly quota ran out the field showed no mark at all even for a company whose logo
          we already hold.
        */
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10">
          <CompanyLogoImg
            /* Keyed on the name, so changing company re-resolves rather than keeping the previous
               company's mark - the same reason the collapsed card is keyed this way. */
            key={value}
            company={value}
            logoUrl={inputLogoUrl ?? undefined}
            from={{ domain: effectiveDomain, brandfetchIconUrl: effectiveIcon }}
            sizeClass="h-4 w-4 rounded"
            eager
          />
        </span>
      )}
      <input
        type="text"
        id={id}
        name={name}
        value={value}
        onChange={e => {
          setSelectedDomain(null);
          setTyping(true);
          // Before the effect that reads it, so a value entered in one go is still recognised as
          // the reader's rather than the parent's.
          touchedRef.current = true;
          // Typing invalidates the selection. Same lifecycle as the logo above it.
          onCompanyIdChange?.(undefined);
          onChange(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => { if (suggestions.length > 0) setOpen(true); }}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={100}
        /*
          THE BROWSER MUST NOT OFFER ITS OWN LIST OVER THIS ONE.

          Without it, a field with a name the person has typed into before gets the browser's
          saved-values popup, which opens ON TOP of these suggestions and hides them: two lists of
          company names, one of them without logos, domains or any connection to what we hold.
          Every other field on these forms already says this - RoleAutocomplete, LocationField and
          FormTextInput all do - and this one was the exception, which is why it was the only
          field it happened on.
        */
        autoComplete="off"
        /* The padding follows the mark rather than the domain, or the text would run under a
           logo that is on screen. */
        className={`${className ?? ""} ${hasClearButton ? "pr-8" : ""} ${showInputLogo ? "pl-8" : ""}`}
      />
      {hasClearButton && (
        <button
          type="button"
          onClick={clearField}
          aria-label="Clear company"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          tabIndex={-1}
        >
          <X size={14} />
        </button>
      )}
      {typeof document !== "undefined" && dropdown && createPortal(dropdown, document.body)}
    </div>
  );
}
