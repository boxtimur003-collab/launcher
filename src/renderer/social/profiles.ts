/** Профили людей (аватар и «о себе») из Firestore: users/{uid}. Одна подписка на человека, пока он где-то виден. */
import { useCallback, useSyncExternalStore } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { cleanAbout, isValidAvatar } from './avatars';

export interface Profile {
  /** 'pk:кот:3', data-URL своего фото или '' (по умолчанию). */
  avatar: string;
  about: string;
}

const EMPTY: Profile = { avatar: '', about: '' };

interface Entry {
  profile: Profile;
  subs: Set<() => void>;
  off: (() => void) | null;
}
const cache = new Map<string, Entry>();

export function toProfile(data: Record<string, unknown> | undefined): Profile {
  const avatar = typeof data?.['avatar'] === 'string' ? data['avatar'] : '';
  const about = typeof data?.['about'] === 'string' ? data['about'] : '';
  return { avatar: isValidAvatar(avatar) ? avatar : '', about: cleanAbout(about) };
}

function entryFor(uid: string): Entry {
  let e = cache.get(uid);
  if (!e) {
    e = { profile: EMPTY, subs: new Set(), off: null };
    cache.set(uid, e);
  }
  return e;
}

function attach(uid: string, e: Entry): void {
  if (e.off) return;
  e.off = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      const next = toProfile(snap.data());
      if (next.avatar === e.profile.avatar && next.about === e.profile.about) return;
      e.profile = next;
      e.subs.forEach((cb) => cb());
    },
    // нет доступа (например, вышли из аккаунта): следующая подписка попробует снова
    () => {
      e.off = null;
    },
  );
}

function subscribe(uid: string, cb: () => void): () => void {
  const e = entryFor(uid);
  e.subs.add(cb);
  attach(uid, e);
  return () => {
    e.subs.delete(cb);
    if (e.subs.size === 0) {
      e.off?.();
      e.off = null;
    }
  };
}

const watched = new Set<string>();
/** Профиль без хука: подписка на человека держится, пока открыто приложение (людей немного). */
export function profileNow(uid: string): Profile {
  const e = entryFor(uid);
  if (!watched.has(uid)) {
    watched.add(uid);
    e.subs.add(() => undefined);
  }
  attach(uid, e);
  return e.profile;
}

export function useProfile(uid: string | null | undefined): Profile {
  // постоянная функция: иначе подписка на Firestore пересоздаётся при каждой перерисовке
  const watch = useCallback(
    (cb: () => void) => (uid ? subscribe(uid, cb) : () => undefined),
    [uid],
  );
  return useSyncExternalStore(
    watch,
    () => (uid ? entryFor(uid).profile : EMPTY),
  );
}
