import type { TimorApi } from '../shared/api';

declare global {
  interface Window {
    timor: TimorApi;
  }
}

export {};
