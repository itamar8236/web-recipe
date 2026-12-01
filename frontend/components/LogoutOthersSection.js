'use client';

import { useState } from 'react';
import { useLanguage } from './Language';
import ConfirmDialog from './ConfirmDialog';
import * as api from '@/lib/api';
import { errorMessage } from '@/lib/i18n';
import styles from './AccountDialog.module.css';

// In "My account": log out every other device of this user, after an "are you sure?" box.
// This device stays logged in. While the admin is logged in as a user, it logs out that
// user's devices, never the admin's.
export default function LogoutOthersSection({ busy, setBusy }) {
  const { t } = useLanguage();
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  async function logOutOthers() {
    setConfirming(false);
    setBusy(true);
    setWorking(true);
    setError('');
    setDone(null);
    try {
      setDone(await api.logoutOtherDevices());
    } catch (err) {
      setError(errorMessage(t, err));
    }
    setBusy(false);
    setWorking(false);
  }

  return (
    <section className={styles.section} aria-labelledby="logout-others-title">
      <h3 id="logout-others-title" className="label">
        {t.logoutOthersTitle}
      </h3>
      <p className="hint">{t.logoutOthersHint}</p>
      <div className={styles.actions}>
        <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirming(true)}>
          {working ? t.loggingOutOthers : t.logoutOthersButton}
        </button>
      </div>
      {done !== null && <p role="status">{t.loggedOutOthers(done)}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          message={t.confirmLogoutOthers}
          confirmLabel={t.logoutOthersButton}
          danger={false}
          onConfirm={logOutOthers}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
