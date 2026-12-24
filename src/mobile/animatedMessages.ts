import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MESSAGE_EXIT_MS, reconcileMobileMessages, type AnimatedMessage, type AnimationMessage } from '../shared/mobileMessageRows';

export function useAnimatedMobileMessages<T extends AnimationMessage>(chat: string, list: readonly T[], count: number): {
  rows: AnimatedMessage<T>[];
  ownNew: (id: string) => boolean;
  finish(id: string): void;
} {
  const [rows, setRows] = useState<AnimatedMessage<T>[]>(() => list.slice(-count).map(message => ({ message, exiting: false })));
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const oldChat = useRef(chat);
  const known = useRef(new Set<string>());
  const timeout = useRef(new Map<string, number>());
  const ownNew = (id: string): boolean => oldChat.current !== chat || !known.current.has(id);
  const finish = useCallback((id: string): void => {
    setRows(prev => prev.filter(row => row.message.id !== id || !row.exiting));
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (): void => setMotion(!media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    const sameChat = oldChat.current === chat;
    oldChat.current = chat;
    known.current = new Set(list.map(m => m.id));
    if (!sameChat) {
      for (const id of timeout.current.values()) window.clearTimeout(id);
      timeout.current.clear();
    }
    setRows(prev => reconcileMobileMessages(sameChat ? prev : [], list.slice(-count), list, sameChat && motion));
  }, [chat, list, count, motion]);

  useEffect(() => {
    const exiting = new Set(rows.filter(row => row.exiting).map(row => row.message.id));
    for (const [id, timer] of timeout.current) {
      if (!exiting.has(id)) { window.clearTimeout(timer); timeout.current.delete(id); }
    }
    for (const id of exiting) {
      if (!timeout.current.has(id)) timeout.current.set(id, window.setTimeout(() => finish(id), MESSAGE_EXIT_MS + 100));
    }
  }, [rows, finish]);
  useEffect(() => {
    const timers = timeout.current;
    return () => { for (const timer of timers.values()) window.clearTimeout(timer); timers.clear(); };
  }, []);
  return { rows, ownNew, finish };
}
