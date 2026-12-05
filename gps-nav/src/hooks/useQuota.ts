import { useSyncExternalStore } from 'react';
import { quota } from '../services/storage/quotaService';

let cached = quota.snapshot();
let version = 0;
let seen = -1;
quota.subscribe(() => {
  version++;
});

/** Instantané du compteur de quota, rafraîchi à chaque transaction. */
export function useQuota() {
  return useSyncExternalStore(quota.subscribe, () => {
    if (seen !== version) {
      seen = version;
      cached = quota.snapshot();
    }
    return cached;
  });
}
