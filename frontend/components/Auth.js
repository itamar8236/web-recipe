'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import * as api from '@/lib/api';
import { useLanguage } from './Language';

// status: 'loading' (asking the backend), 'error' (the backend couldn't say; `error`
// holds why), 'anonymous' (show the login screen), 'guest' (full app, nothing saved), or
// 'user' (logged in), or 'pending' (logged in, but the admin hasn't approved the sign-up
// yet, so only the waiting screen shows).
const AuthContext = createContext(null);

const loggedIn = (user) => ({ status: user.pending ? 'pending' : 'user', user });

// A user's own default language (from "My account") replaces the Hebrew the app opens in,
// whenever the app learns who logged in. After that, the header's toggle rules.
const defaultLanguage = (user) => (user.hebrewDefault ? 'he' : 'en');

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState({ status: 'loading', user: null });
  // Bumped by "Try again" to ask the backend once more.
  const [check, setCheck] = useState(0);
  const { setLang } = useLanguage();

  useEffect(() => {
    let cancelled = false;
    api.getMe().then(
      (user) => {
        if (cancelled) return;
        if (user) setLang(defaultLanguage(user));
        setAuth(user ? loggedIn(user) : { status: 'anonymous', user: null });
      },
      // getMe answers null when nobody is logged in, so this is the network or the server
      // failing. The user may well be logged in, so they aren't sent to the login screen.
      (error) => {
        if (!cancelled) setAuth({ status: 'error', user: null, error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [check, setLang]);

  useEffect(() => {
    // A data request that finds the session gone (e.g. the session was removed on the
    // server) brings back the login screen.
    api.setLoggedOutHandler(() => {
      setLang('he');
      setAuth({ status: 'anonymous', user: null });
    });
  }, [setLang]);

  // A guest's data lives only in memory and a user's comes from the backend. Every change
  // of who uses the app also empties the guest store, so one guest's data never shows
  // for the next person. Going back to the login screen also goes back to Hebrew, so a
  // user's own default language never carries over to the next person on the device.
  const switchTo = (next) => {
    api.setGuestMode(next.status === 'guest');
    if (next.status === 'anonymous') setLang('he');
    setAuth(next);
  };

  const value = {
    ...auth,
    async logIn(username, password) {
      const user = await api.login(username, password);
      setLang(defaultLanguage(user));
      switchTo(loggedIn(user));
    },
    async signUp(username, password) {
      const user = await api.register(username, password);
      setLang(defaultLanguage(user));
      switchTo(loggedIn(user));
    },
    // Throws when the backend can't be reached: the user stays logged in, and the caller
    // says so, so nobody leaves a device thinking they logged out.
    async logOut() {
      await api.logout();
      switchTo({ status: 'anonymous', user: null });
    },
    // The waiting screen's "Check again". Returns whether the user is still waiting; it
    // throws, and nothing changes, if the backend can't be reached.
    async checkApproval() {
      const user = await api.getMe();
      switchTo(user ? loggedIn(user) : { status: 'anonymous', user: null });
      return Boolean(user?.pending);
    },
    retry() {
      setAuth({ status: 'loading', user: null });
      setCheck((n) => n + 1);
    },
    // Changing the default language also switches to it now, unless `keepLanguage` (the
    // edit page, where the language stays fixed until Save or Cancel).
    async updateAccount(changes, { keepLanguage = false } = {}) {
      const user = await api.updateAccount(changes);
      if ('hebrewDefault' in changes && !keepLanguage) setLang(defaultLanguage(user));
      setAuth({ status: 'user', user });
    },
    continueAsGuest() {
      switchTo({ status: 'guest', user: null });
    },
    // A guest who wants to log in goes back to the login screen.
    leaveGuest() {
      switchTo({ status: 'anonymous', user: null });
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
