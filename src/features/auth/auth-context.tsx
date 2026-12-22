import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { apiRequest } from '../../lib/api-client.ts';
import {
  getFirebaseClientAuth,
  isFirebaseClientConfigured,
} from '../../lib/firebase.ts';

export interface AuthContextValue {
  configured: boolean;
  initializing: boolean;
  firebaseUser: User | null;
  profile: AuthenticatedUserDto | null;
  authError: string | null;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (params: {
    fullName: string;
    email: string;
    password: string;
    preferredLocale: SupportedLocale;
  }) => Promise<void>;
  signInGoogle: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isFirebaseClientConfigured();
  const [initializing, setInitializing] = useState(configured);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthenticatedUserDto | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncWithBackend = useCallback(
    async (
      user: User,
      metadata?: { fullName?: string; preferredLocale?: SupportedLocale },
    ) => {
      const idToken = await user.getIdToken();
      const response = await apiRequest<AuthenticatedUserDto>('/api/v1/auth/session', {
        method: 'POST',
        idToken,
        body: metadata ?? {},
      });
      setProfile(response.data);
      return response.data;
    },
    [],
  );

  useEffect(() => {
    if (!configured) {
      setInitializing(false);
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let active = true;

    void getFirebaseClientAuth().then((auth) => {
      if (!auth || !active) {
        setInitializing(false);
        return;
      }

      unsubscribe = onIdTokenChanged(auth, async (user) => {
        if (!active) {
          return;
        }
        setFirebaseUser(user);
        if (!user) {
          setProfile(null);
          setInitializing(false);
          return;
        }

        try {
          await syncWithBackend(user);
          setAuthError(null);
        } catch (error) {
          setAuthError(error instanceof Error ? error.message : 'Session synchronization failed');
        } finally {
          if (active) {
            setInitializing(false);
          }
        }
      });
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [configured, syncWithBackend]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      const auth = await getFirebaseClientAuth();
      if (!auth) {
        throw new Error('Firebase authentication is not configured.');
      }
      const credential = await signInWithEmailAndPassword(auth, email, password);
      await syncWithBackend(credential.user);
    },
    [syncWithBackend],
  );

  const registerEmail = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
      preferredLocale: SupportedLocale;
    }) => {
      setAuthError(null);
      const auth = await getFirebaseClientAuth();
      if (!auth) {
        throw new Error('Firebase authentication is not configured.');
      }
      const credential = await createUserWithEmailAndPassword(auth, params.email, params.password);
      await updateProfile(credential.user, { displayName: params.fullName });
      await syncWithBackend(credential.user, {
        fullName: params.fullName,
        preferredLocale: params.preferredLocale,
      });
    },
    [syncWithBackend],
  );

  const signInGoogle = useCallback(async () => {
    setAuthError(null);
    const auth = await getFirebaseClientAuth();
    if (!auth) {
      throw new Error('Firebase authentication is not configured.');
    }
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    await syncWithBackend(credential.user);
  }, [syncWithBackend]);

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) {
      return;
    }
    setAuthError(null);
    // Force refresh ID token so newly approved roles/claims take effect immediately
    const idToken = await firebaseUser.getIdToken(true);
    const response = await apiRequest<AuthenticatedUserDto>('/api/v1/auth/me', {
      method: 'GET',
      idToken,
    });
    setProfile(response.data);
  }, [firebaseUser]);

  const logout = useCallback(async () => {
    const auth = await getFirebaseClientAuth();
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        await apiRequest('/api/v1/auth/logout', { method: 'POST', idToken });
      } catch (error) {
        console.warn('Audit logout notification failed:', error instanceof Error ? error.message : error);
      }
    }
    if (auth) {
      await signOut(auth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setAuthError(null);
  }, [firebaseUser]);

  const clearError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      initializing,
      firebaseUser,
      profile,
      authError,
      signInEmail,
      registerEmail,
      signInGoogle,
      refreshProfile,
      logout,
      clearError,
    }),
    [
      configured,
      initializing,
      firebaseUser,
      profile,
      authError,
      signInEmail,
      registerEmail,
      signInGoogle,
      refreshProfile,
      logout,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
