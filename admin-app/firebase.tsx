import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, initializeFirestore, Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyB6u7J56MOiqh6if6hbZmCwOfcUO2nA6ho",
  authDomain: "gigamart-26c26.firebaseapp.com",
  projectId: "gigamart-26c26",
  storageBucket: "gigamart-26c26.firebasestorage.app",
  messagingSenderId: "313080631029",
  appId: "1:313080631029:web:ee23ba54c79b8081ce7fbc",
  measurementId: "G-ZS99STECQC"
};

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalForceLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const db = createFirestoreInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
