/**
 * Этот конфиг не секретный: доступ к данным ограничивают правила из папки firebase/.
 * Ключ service account сюда класть нельзя.
 */
import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { forceWebSockets, getDatabase } from 'firebase/database';
import { getFirestore } from 'firebase/firestore';

const app = initializeApp({
  apiKey: 'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',
  authDomain: 'launcher-timor.firebaseapp.com',
  databaseURL: 'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'launcher-timor',
  storageBucket: 'launcher-timor.firebasestorage.app',
  messagingSenderId: '660323428101',
  appId: '1:660323428101:web:abca786794bf8dfb68f96c',
});

// без всплывающих окон: они не работают из file://
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
export const db = getFirestore(app);
// Один сбой WebSocket SDK запоминает в localStorage (папка данных) и дальше ходит через long polling,
// а тот подгружает скрипты с сервера, что у нас запрещено (CSP). Поэтому только WebSocket.
forceWebSockets();
export const rtdb = getDatabase(app);
