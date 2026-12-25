import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

const SEARCH_DELAY_MS = 300;

/**
 * A search box kept in the link as `?q=`. What is typed becomes the search
 * a moment after typing stops, once it is at least `minLength` characters;
 * anything shorter searches for nothing.
 */
export function useSearchBox(minLength: number) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [typed, setTyped] = useState(q);

  useEffect(() => {
    const term = typed.trim();
    const next = term.length >= minLength ? term : '';
    if (next === q) return;
    const timer = setTimeout(() => {
      setParams(
        (old) => {
          const p = new URLSearchParams(old);
          if (next) p.set('q', next);
          else p.delete('q');
          return p;
        },
        { replace: true },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed, q, minLength, setParams]);

  return { q, typed, setTyped };
}
