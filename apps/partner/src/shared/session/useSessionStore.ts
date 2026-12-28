import { createSecureSessionStorage, createSessionStore } from '@lp/mobile-core';

export const useSessionStore = createSessionStore(createSecureSessionStorage('last-promise-partner.session.v1'));
