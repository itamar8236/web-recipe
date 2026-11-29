'use client';

import { useEffect, useState } from 'react';
import { useLanguage } from './Language';
import ConfirmDialog from './ConfirmDialog';
import * as api from '@/lib/api';
import { errorMessage } from '@/lib/i18n';
// The same cards as a finished import, so they read as "something is waiting for you".
import styles from './ImportCards.module.css';

// Admin only, on Home: one card per sign-up waiting for approval, to approve or remove.
export default function PendingUsers() {
  const { t } = useLanguage();
  const [users, setUsers] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState(null); // shown through errorMessage, so it follows the language

  useEffect(() => {
    // Only extra cards: if this fails, Home just shows none.
    api.getPendingUsers().then(setUsers).catch(() => {});
  }, []);

  async function decide(user, action) {
    setRemoving(null);
    setError(null);
    setBusyId(user.id);
    try {
      await action(user.id);
      setUsers((list) => list.filter((u) => u.id !== user.id));
    } catch (err) {
      setError(err);
    }
    setBusyId(null);
  }

  if (users.length === 0 && !error) return null;

  return (
    <div className={styles.area}>
      {error && <p className="error" role="alert">{errorMessage(t, error)}</p>}
      <ul className={styles.list}>
        {users.map((user) => (
          <li key={user.id} className={`${styles.card} ${styles.ready}`}>
            <div className={styles.body}>
              <p className={styles.title} dir="auto">{t.newMember(user.username)}</p>
              <p className={styles.text}>{t.newMemberHint}</p>
              <div className={styles.actions}>
                <button type="button" className="button" disabled={busyId === user.id} onClick={() => decide(user, api.approveUser)}>
                  {t.approveMember}
                </button>
                <button type="button" className="button secondary" disabled={busyId === user.id} onClick={() => setRemoving(user)}>
                  {t.removeMember}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {removing && (
        <ConfirmDialog
          message={t.confirmRemoveMember(removing.username)}
          confirmLabel={t.removeMember}
          onConfirm={() => decide(removing, api.removePendingUser)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
