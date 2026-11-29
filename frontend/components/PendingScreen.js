'use client';

import { useState } from 'react';
import { useAuth } from './Auth';
import { useLanguage } from './Language';
import { errorMessage } from '@/lib/i18n';
import styles from './Shell.module.css';

// In place of the app for someone who signed up and is waiting for the admin's approval.
// They stay logged in, so once approved the app simply opens; meanwhile they can use it as
// a guest (reopening the app brings this screen back) or log out.
export default function PendingScreen() {
  const { t } = useLanguage();
  const { user, checkApproval, continueAsGuest, logOut } = useAuth();
  // 'still' or an error, turned into text only when shown, so it follows the language.
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setResult(null);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setResult(error);
    }
    setBusy(false);
  }

  const check = () =>
    run(async () => {
      if (await checkApproval()) setResult('still');
    });
  const message = result === 'still' ? t.pendingStill : result && errorMessage(t, result);

  return (
    <div className={styles.checkFailed}>
      <p className={styles.checkFailedTitle}>⏳ {t.pendingTitle}</p>
      <p dir="auto">{t.pendingText(user.username)}</p>
      <button type="button" className="button" disabled={busy} onClick={check}>
        {t.pendingCheck}
      </button>
      {message && <p role="status">{message}</p>}
      <button type="button" className="button secondary" disabled={busy} onClick={continueAsGuest}>
        {t.continueAsGuest}
      </button>
      <p className="hint">{t.guestNote}</p>
      <button type="button" className="button secondary" disabled={busy} onClick={() => run(logOut)}>
        {t.logOut}
      </button>
    </div>
  );
}
