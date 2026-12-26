"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { searchPlaces, type Hit } from "@/lib/city-maker/geocode";

export function PlaceSearch({ onPick }: { onPick: (hit: Hit) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ query: string; hits: Hit[]; failed?: boolean }>();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** Enter was pressed before the results: the first one is taken when it arrives. */
  const [eager, setEager] = useState("");
  const [tries, setTries] = useState(0);
  const latest = useRef(onPick);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const query = text.trim();

  useEffect(() => {
    latest.current = onPick;
  });
  // On a slow network people type before the page can listen. What they wrote is still in the field.
  useEffect(() => {
    const early = input.current?.value;
    if (!early) return;
    queueMicrotask(() => {
      setText(early);
      setOpen(true);
    });
  }, []);
  const pick = (hit: Hit) => {
    latest.current(hit);
    setText("");
    setFound(undefined);
    setEager("");
    setOpen(false);
    input.current?.blur();
  };

  const hurry = eager === query;
  useEffect(() => {
    if (query.length < 2) return;
    const control = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(query, control.signal)
        .then((hits) => {
          if (hurry && hits[0]) return pick(hits[0]);
          setFound({ query, hits });
          setActive(0);
        })
        .catch(() => {
          if (control.signal.aborted) return;
          setFound({ query, hits: [], failed: true });
        });
    }, hurry ? 0 : 400);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [query, hurry, tries]);

  const waiting = hurry && query.length > 1 && found?.query !== query;
  // While a word grows its last results stay, but those of another word must not be there to tap.
  const related = !!found && (query.startsWith(found.query) || found.query.startsWith(query));
  const hits = query.length > 1 && !waiting && related ? found.hits : [];
  const settled = found?.query === query;
  // Phones hide the keyboard, and with it the focus, on Enter.
  const visible = waiting || (open && query.length > 1 && (hits.length > 0 || settled));

  return (
    <form
      className="maker-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        // Results of an earlier word must not be taken for this one.
        if (settled && hits[active]) pick(hits[active]);
        else if (query.length > 1) {
          setOpen(true);
          if (settled && !found.failed) return;
          setEager(query);
          setFound(undefined);
          if (found?.failed) setTries((n) => n + 1);
        }
      }}
    >
      <Search size={18} aria-hidden />
      <input
        ref={input}
        id="place"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setEager("");
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setEager("");
          }
          if (!visible || !hits.length || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
        }}
        placeholder="Your city or landmark"
        aria-label="City or place"
        role="combobox"
        aria-expanded={visible}
        aria-controls={list}
        aria-activedescendant={visible && hits.length ? `${list}-${active}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
      />
      <ul id={list} role="listbox" aria-label="Places" hidden={!visible}>
        {hits.map((hit, i) => (
          <li
            key={hit.id}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === active}
            // Keeps the focus, whose loss closes the list. On iPhones, doing it on pointerdown does not.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(hit)}
          >
            <strong>{hit.name}</strong> <span>{hit.detail}</span>
          </li>
        ))}
        {waiting && <li className="empty" role="presentation">Searching…</li>}
        {!hits.length && settled && (
          <li className="empty" role="presentation">
            {found?.failed ? "Search is not answering. Pick the area on the map instead." : `Nothing found for “${query}”.`}
          </li>
        )}
      </ul>
    </form>
  );
}
