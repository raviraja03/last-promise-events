import { create } from 'zustand';

import { createSecureSessionStorage } from '@lp/mobile-core';

const storage = createSecureSessionStorage('last-promise-partner.business.v1');

/**
 * The business chosen in the switcher. A display preference only: every request carries the id in
 * its path and the server checks the membership again.
 */
export const useSelectedBusiness = create<{ businessId: string | null; restore: () => Promise<void>; select: (businessId: string) => void }>((set) => ({
  businessId: null,
  restore: async () => set({ businessId: await storage.get().catch(() => null) }),
  select: (businessId) => {
    set({ businessId });
    void storage.set(businessId).catch(() => undefined);
  },
}));
