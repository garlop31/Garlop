import { useEffect } from 'react';

/**
 * Garde l'écran allumé tant que `active` est vrai (API Screen Wake Lock).
 * Le verrou est libéré par le navigateur quand la page est masquée : on le redemande
 * automatiquement au retour au premier plan.
 */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;

    let lock = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request('screen');
        if (cancelled) l.release().catch(() => {});
        else lock = l;
      } catch { /* refusé (économie d'énergie…) : sans conséquence */ }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock) lock.release().catch(() => {});
    };
  }, [active]);
}
