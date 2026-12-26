/** Default app and exact public web auth configuration, same SDK persistence as
 * existing first-party website. No token copying, sign-in or DB calls here. */
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } from 'firebase/auth';
const app = initializeApp({
  apiKey: 'AIzaSyBrTeyaF7ldjd5h4Nq8DMGpJyL4YRd5ytw',
  authDomain: 'launcher-timor.firebaseapp.com',
  databaseURL: 'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'launcher-timor',
  storageBucket: 'launcher-timor.firebasestorage.app',
  messagingSenderId: '660323428101',
  appId: '1:660323428101:web:abca786794bf8dfb68f96c',
});
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});
