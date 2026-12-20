/**
 * [FILE BARU] LiveSearch — input pencarian dengan debounce, suggestions,
 * dan keyboard navigation. Tekan "/" untuk fokus (via upgrade-interactive.js).
 */
import { useNavigate, useSearchParams } from "@remix-run/react";
import { Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "~/lib/utils/cn";

export function LiveSearch({
  placeholder = "Cari… (tekan /)",
  basePath,
  suggestions = [],
  debounceMs = 300,
  className,
}: {
  placeholder?: string;
  /** Path yang akan di-navigate dengan ?q=... saat submit */
  basePath?: string;
  suggestions?: string[];
  debounceMs?: number;
  className?: string;
}) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [value, setValue] = useState(params.get("q") ?? "");
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredSuggestions = suggestions
    .filter(
      (s) => s.toLowerCase().includes(value.toLowerCase()) && s !== value,
    )
    .slice(0, 6);

  const showDropdown = focused && filteredSuggestions.length > 0 && value.length > 0;

  const submit = useCallback(
    (q: string) => {
      if (!basePath) return;
      const p = new URLSearchParams(params);
      if (q.trim()) p.set("q", q.trim());
      else p.delete("q");
      p.delete("page");
      navigate(`${basePath}?${p.toString()}`);
    },
    [basePath, navigate, params],
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setValue(v);
    setActiveIdx(-1);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (basePath) {
      debounceRef.current = setTimeout(() => submit(v), debounceMs);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) {
      if (e.key === "Enter" && basePath) {
        e.preventDefault();
        if (debounceRef.current) clearTimeout(debounceRef.current);
        submit(value);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, filteredSuggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0) {
        const s = filteredSuggestions[activeIdx];
        if (s) {
          setValue(s);
          submit(s);
          setFocused(false);
        }
      } else {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        submit(value);
      }
    } else if (e.key === "Escape") {
      setFocused(false);
    }
  };

  const clear = () => {
    setValue("");
    submit("");
    inputRef.current?.focus();
  };

  // Daftarkan ke shortcut "/" yang dikirim JS
  useEffect(() => {
    const handler = () => inputRef.current?.focus();
    window.addEventListener("rsv:focus-search", handler);
    return () => window.removeEventListener("rsv:focus-search", handler);
  }, []);

  return (
    <div className={cn("relative", className)}>
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
          aria-hidden
        />
        <input
          ref={inputRef}
          name="q"
          type="search"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          className={cn(
            "h-10 w-full rounded-lg border border-input bg-background/60 pl-9 pr-9",
            "text-sm placeholder:text-muted-foreground",
            "transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/50",
            "backdrop-blur-sm",
          )}
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-haspopup="listbox"
          autoComplete="off"
        />
        {value && (
          <button
            type="button"
            onClick={clear}
            className="absolute right-2.5 flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            aria-label="Hapus pencarian"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {/* Dropdown suggestions */}
      {showDropdown && (
        <ul
          role="listbox"
          className={cn(
            "absolute top-full z-50 mt-1 w-full overflow-hidden rounded-xl border border-border",
            "bg-popover shadow-[var(--shadow-lg)] animate-scale-in",
          )}
        >
          {filteredSuggestions.map((s, i) => (
            <li
              key={s}
              role="option"
              aria-selected={i === activeIdx}
              className={cn(
                "flex cursor-pointer items-center gap-2 px-3 py-2 text-sm transition-colors",
                i === activeIdx ? "bg-primary/10 text-primary" : "hover:bg-accent/60",
              )}
              onMouseDown={() => {
                setValue(s);
                submit(s);
                setFocused(false);
              }}
            >
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
