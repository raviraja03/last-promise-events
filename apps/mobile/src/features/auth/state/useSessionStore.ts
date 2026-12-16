import { createSecureSessionStorage, createSessionStore } from '@lp/mobile-core';

// The key is unchanged from Day 1 so existing installs keep their stored session.
export const useSessionStore = createSessionStore(createSecureSessionStorage('last-promise.session.v1'));
