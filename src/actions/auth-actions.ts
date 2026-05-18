'use server';

import * as admin from 'firebase-admin';

function getAdminApp() {
  if (!admin.apps.length) {
    try {
      admin.initializeApp({
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'clinicflow-api-banc-3871-3813b',
      });
    } catch (error) {
      console.error('Firebase Admin initialization error:', error);
    }
  }
  return admin.app();
}

/**
 * Changes a user's email in Firebase Auth.
 * This runs securely on the server and bypasses client-side restrictions.
 */
export async function changeUserEmailInAuth(uid: string, newEmail: string) {
  try {
    const app = getAdminApp();
    const auth = app.auth();
    
    await auth.updateUser(uid, {
      email: newEmail,
      emailVerified: false
    });
    
    return { success: true };
  } catch (error: any) {
    console.error('Error changing user email in auth:', error);
    return { success: false, error: error.message || 'Unknown error' };
  }
}

/**
 * Reclaims a user account by updating its email, password, and displayName in Firebase Auth.
 */
export async function reclaimUserInAuth(uid: string, email: string, password?: string, displayName?: string) {
  try {
    const app = getAdminApp();
    const auth = app.auth();
    
    const updateData: any = {
      email,
      emailVerified: false,
    };
    
    if (password) {
      updateData.password = password;
    }
    if (displayName) {
      updateData.displayName = displayName;
    }
    
    await auth.updateUser(uid, updateData);
    
    return { success: true };
  } catch (error: any) {
    console.error('Error reclaiming user in auth:', error);
    return { success: false, error: error.message || 'Unknown error' };
  }
}

