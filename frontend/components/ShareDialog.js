'use client';

import { useEffect, useRef } from 'react';
import { useLanguage } from './Language';
import styles from './ShareDialog.module.css';

// What to share: a link (for someone who uses the app) or the whole recipe as text (for
// anyone). Each choice says who it is for, so nobody has to know what "a link to Browse" means.
// `onPick` gets 'link', 'text' or 'file' (the recipe as one HTML file); a link or text must share at once, since the browser lets the share
// sheet open only right after a tap. A private recipe (`linkAllowed` false) has no link,
// since Browse shows only public ones: a line says why, instead of a button that can't work.
export default function ShareDialog({ linkAllowed, onPick, onCancel }) {
  const { t } = useLanguage();
  const ref = useRef(null);

  useEffect(() => {
    ref.current.showModal();
  }, []);

  const choice = (kind, label, hint) => (
    <button type="button" className={styles.choice} onClick={() => onPick(kind)}>
      <span className={styles.label}>{label}</span>
      <span className={styles.hint}>{hint}</span>
    </button>
  );

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="share-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="share-title" className={styles.title}>{t.shareHow}</h2>
      <div className={styles.choices}>
        {linkAllowed && choice('link', t.shareAsLink, t.shareAsLinkHint)}
        {choice('text', t.shareAsText, t.shareAsTextHint)}
      </div>
      {!linkAllowed && <p className={styles.note}>{t.shareLinkNeedsPublic}</p>}
      {/* Rarely used, so a quiet button rather than a third big tile. */}
      <button type="button" className={styles.fileChoice} onClick={() => onPick('file')}>
        <span className={styles.fileLabel}>{t.shareAsFile}</span>
        <span className={styles.hint}>{t.shareAsFileHint}</span>
      </button>
      <button type="button" className={`button secondary ${styles.cancel}`} onClick={onCancel}>
        {t.cancel}
      </button>
    </dialog>
  );
}
