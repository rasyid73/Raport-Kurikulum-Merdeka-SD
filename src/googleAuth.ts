import { initializeApp, FirebaseApp, FirebaseOptions } from "firebase/app";
import { getAuth, Auth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User, signOut } from "firebase/auth";

type LocalFirebaseConfig = FirebaseOptions & { firestoreDatabaseId?: string };

const envFirebaseConfig: LocalFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || undefined,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || undefined
};

// Optional local fallback so builds succeed on GitHub clones without firebase-applet-config.json
const localConfigModules = import.meta.glob<Record<string, any>>("../firebase-applet-config.json", {
  eager: true
});
const localConfigEntry = Object.values(localConfigModules)[0];
const localFirebaseConfig: LocalFirebaseConfig | null =
  localConfigEntry && typeof localConfigEntry === "object"
    ? ((localConfigEntry.default || localConfigEntry) as LocalFirebaseConfig)
    : null;

const firebaseConfig: LocalFirebaseConfig | null = envFirebaseConfig.apiKey
  ? envFirebaseConfig
  : localFirebaseConfig;

// Safely initialize Firebase App (never crash page boot if browser blocks storage or config is absent)
let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
try {
  if (firebaseConfig && firebaseConfig.apiKey) {
    app = initializeApp(firebaseConfig);
    authInstance = getAuth(app);
  }
} catch (err) {
  console.warn("Firebase Auth initialization skipped:", err);
}
export const auth = authInstance;

// Configure Google OAuth Provider
const provider = new GoogleAuthProvider();
provider.addScope("https://www.googleapis.com/auth/spreadsheets");
provider.addScope("https://www.googleapis.com/auth/drive.file");

// Flag to indicate if we are in the middle of a sign-in flow
let isSigningIn = false;
// Cache the access token in-memory only (DO NOT store in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

// Initialize auth state listener
export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (!authInstance) {
    return () => {};
  }
  return onAuthStateChanged(authInstance, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

// Start Google sign-in popup flow (Google Sheets integration)
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  if (!authInstance) {
    throw new Error("Layanan login Google tidak tersedia pada browser ini.");
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(authInstance, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Gagal memperoleh token akses Google dari Autentikasi Firebase.");
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error("Kesalahan Autentikasi Google:", error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

// Lightweight Google sign-in for Application Login (verifies Firebase ID token on server)
const loginProvider = new GoogleAuthProvider();
loginProvider.addScope("email");
loginProvider.addScope("profile");
loginProvider.setCustomParameters({ prompt: "select_account" });

export const googleAppSignIn = async (): Promise<{ user: User; idToken: string }> => {
  if (!authInstance) {
    throw new Error("Layanan login Google tidak tersedia pada browser ini.");
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(authInstance, loginProvider);
    const idToken = await result.user.getIdToken();
    if (!idToken) {
      throw new Error("Token identitas Google tidak diterima.");
    }
    return { user: result.user, idToken };
  } finally {
    isSigningIn = false;
  }
};

// Retrieve current cached token
export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

// Set token manually (useful for callback synchronization)
export const setAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

// Standard Sign-out
export const logout = async () => {
  if (authInstance) {
    try {
      await signOut(authInstance);
    } catch {
      // Ignore signOut error when offline or unavailable
    }
  }
  cachedAccessToken = null;
};

