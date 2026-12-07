import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, onSessionEnded, type AuthCredential, type Session } from "./api/client";

// People sign in with an email and password, which starts a session on the
// server. The token lives in sessionStorage: it goes when the tab closes, and
// signing out ends it on the server too, so a copy of it stops working.
// API keys still work, for testers and their tools.
const SESSION_KEY = "booking.session";
const API_KEY = "booking.apiKey";

type StoredSession = { token: string; expiresAt: string };

export const SESSION_ENDED = "Your session has ended. Please sign in again.";

/**
 * The credential for a request that needs a signed-in buyer. Signed out (or
 * signed out since the page loaded), it fails the way the API would: 401.
 */
export function required(credential: AuthCredential | null): AuthCredential {
  if (!credential) throw new ApiError(401, SESSION_ENDED);
  return credential;
}

type Auth = {
  credential: AuthCredential | null;
  /** Why you were signed out, when it wasn't by choice. */
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** Start a sign-up; resolves to what to tell the person (check your email). */
  signUp: (name: string, email: string, password: string) => Promise<string>;
  /** Finish a sign-up with the emailed token, and sign in. */
  confirmSignUp: (token: string) => Promise<void>;
  signInWithKey: (key: string) => Promise<void>;
  signOut: () => void;
};

const AuthContext = createContext<Auth | null>(null);

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Private mode: stay signed in for this page only.
  }
}

function storedCredential(): AuthCredential | null {
  const raw = read(SESSION_KEY);
  if (raw) {
    try {
      const session = JSON.parse(raw) as StoredSession;
      if (typeof session.token === "string" && Date.parse(session.expiresAt) > Date.now()) {
        return { token: session.token };
      }
    } catch {
      // Not ours, or damaged: sign in again.
    }
    write(SESSION_KEY, null);
  }
  const key = read(API_KEY);
  return key ? { apiKey: key } : null;
}

/** Longest name the API takes at sign-up (RegisterIn.name). */
export const MAX_NAME = 100;

/** The message to show when signing in or up fails. */
function authErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      const minutes = error.retryAfterSeconds ? Math.ceil(error.retryAfterSeconds / 60) : null;
      return minutes
        ? `Too many attempts. Please try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
        : "Too many attempts. Please try again later.";
    }
    // 400, 401 and 409 are written for people: a password rule, "Email or
    // password is incorrect", a sign-up link that's no good, "That email has
    // an account now".
    if ([400, 401, 409].includes(error.status)) return error.message;
    if (error.status === 422) return "Check your name and email address and try again.";
  }
  return "We couldn't reach the booking service. Please try again.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [credential, setCredential] = useState<AuthCredential | null>(storedCredential);
  const [notice, setNotice] = useState<string | null>(null);

  const start = useCallback((session: Session) => {
    write(API_KEY, null);
    write(SESSION_KEY, JSON.stringify({ token: session.token, expiresAt: session.expires_at }));
    setNotice(null);
    setCredential({ token: session.token });
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!email.trim() || !password) throw new Error("Enter your email and password.");
      try {
        start(await api.login(email, password));
      } catch (error) {
        throw new Error(authErrorMessage(error), { cause: error });
      }
    },
    [start],
  );

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    if (!name.trim() || !email.trim() || !password) {
      throw new Error("Enter your name, email and a password.");
    }
    // The API's limit. Said here, so a long name isn't reported as a bad email.
    if (name.trim().length > MAX_NAME)
      throw new Error(`Your name can be up to ${MAX_NAME} characters.`);
    try {
      return (await api.signUp(name.trim(), email, password)).detail;
    } catch (error) {
      throw new Error(authErrorMessage(error), { cause: error });
    }
  }, []);

  const confirmSignUp = useCallback(
    async (token: string) => {
      try {
        start(await api.confirmSignUp(token));
      } catch (error) {
        throw new Error(authErrorMessage(error), { cause: error });
      }
    },
    [start],
  );

  const signInWithKey = useCallback(async (key: string) => {
    const trimmed = key.trim();
    if (!trimmed) throw new Error("Enter an API key.");
    try {
      await api.listOrders({ apiKey: trimmed }); // a cheap call that needs a valid key
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        throw new Error("That API key wasn't recognized.", { cause: error });
      }
      throw new Error("We couldn't reach the booking service. Please try again.", { cause: error });
    }
    write(SESSION_KEY, null);
    write(API_KEY, trimmed);
    setNotice(null);
    setCredential({ apiKey: trimmed });
  }, []);

  const forget = useCallback(() => {
    write(SESSION_KEY, null);
    write(API_KEY, null);
    setCredential(null);
  }, []);

  const signOut = useCallback(() => {
    if (credential && "token" in credential) {
      // End it on the server too. If that fails (offline), the token still
      // goes from this browser, and expires on its own.
      api.logout(credential.token).catch(() => undefined);
    }
    setNotice(null);
    forget();
  }, [credential, forget]);

  // The API refused our session: it expired, or was ended elsewhere (a
  // password change). Sign out here too and say why.
  useEffect(
    () =>
      onSessionEnded(() => {
        forget();
        setNotice(SESSION_ENDED);
      }),
    [forget],
  );

  const value = useMemo(
    () => ({ credential, notice, signIn, signUp, confirmSignUp, signInWithKey, signOut }),
    [credential, notice, signIn, signUp, confirmSignUp, signInWithKey, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside <AuthProvider>");
  return auth;
}
