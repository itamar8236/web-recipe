'use client';

import { useState } from 'react';
import { useLanguage } from './Language';
import ConfirmDialog from './ConfirmDialog';
import * as api from '@/lib/api';
import { errorMessage } from '@/lib/i18n';
import styles from './AccountDialog.module.css';

// In "My account" for everyone but the admin (who can't be deleted): delete the account and
// everything in it, after an "are you sure?" box. The page then reloads, so every screen
// starts over: the login screen, or the admin's own app when the admin was logged in as
// this user.
export default function DeleteAccountSection({ busy, setBusy }) {
  const { t } = useLanguage();
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    setConfirming(false);
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full reload, so no screen keeps the deleted user's data
      window.location.assign('/');
    } catch (err) {
      setError(errorMessage(t, err));
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="delete-account-title">
      <h3 id="delete-account-title" className="label">
        {t.deleteAccountTitle}
      </h3>
      <p className="hint">{t.deleteAccountHint}</p>
      <div className={styles.actions}>
        <button type="button" className="button danger" disabled={busy} onClick={() => setConfirming(true)}>
          {busy ? t.deletingAccount : t.deleteAccountButton}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          message={t.confirmDeleteAccount}
          confirmLabel={t.deleteAccountButton}
          onConfirm={remove}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
