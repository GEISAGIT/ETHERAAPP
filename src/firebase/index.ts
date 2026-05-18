'use client';

import { firebaseConfig } from '@/firebase/config';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import { FirebaseStorage, getStorage } from 'firebase/storage';

// IMPORTANT: DO NOT MODIFY THIS FUNCTION
export function initializeFirebase() {
  if (getApps().length) {
    return getSdks(getApp());
  }
  
  // Try auto-init (works on App Hosting runtime)
  try {
    const app = initializeApp();
    return getSdks(app);
  } catch (e) {
    // Expected to fail during local build or if not on App Hosting
  }

  // Fallback to config from env vars
  if (firebaseConfig.apiKey) {
    try {
      const app = initializeApp(firebaseConfig);
      return getSdks(app);
    } catch (e) {
      console.error("Firebase fallback init failed:", e);
    }
  }

  // If we're here, we're likely in a build environment without env vars
  // Return nulls to allow the build to continue without crashing
  return {
    firebaseApp: null,
    auth: null,
    firestore: null,
    storage: null,
  } as any;
}


export function getSdks(firebaseApp: FirebaseApp) {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: getFirestore(firebaseApp),
    storage: getStorage(firebaseApp)
  };
}

export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './non-blocking-updates';
export * from './non-blocking-login';
export * from './errors';
export * from './error-emitter';
