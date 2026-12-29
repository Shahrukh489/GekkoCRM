import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(max-width: 767px)');
const subscribe = (cb: () => void) => { const q = query(); q.addEventListener('change', cb); return () => q.removeEventListener('change', cb); };

/** True on phone-sized screens (below Tailwind's md). */
export const usePhone = () => useSyncExternalStore(subscribe, () => query().matches);
