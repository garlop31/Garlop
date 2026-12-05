import { useEffect, useState } from 'react';

/** Renvoie `value` avec un retard de `delay` ms (réinitialisé à chaque changement). */
export function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
