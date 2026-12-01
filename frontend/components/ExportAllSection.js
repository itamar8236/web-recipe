'use client';

import { useState } from 'react';
import { useLanguage } from './Language';
import * as api from '@/lib/api';
import { errorMessage } from '@/lib/i18n';
import { byName, downloadFile, fileEntries, fileName, loadPictures, recipesFile } from '@/lib/exportFile';
import styles from './AccountDialog.module.css';

// Near the bottom of "My account" (above "Delete my account"), since it is rarely used:
// every recipe of the user's in one HTML file, sorted by name with a table of contents. The
// small thumb of each picture keeps a file of hundreds of recipes light enough for a phone.
export default function ExportAllSection({ busy, setBusy }) {
  const { lang, t } = useLanguage();
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);

  async function download() {
    setBusy(true);
    setPreparing(true);
    setError('');
    try {
      const [recipes, tags] = await Promise.all([api.getRecipes(), api.getTags()]);
      if (recipes.length === 0) {
        setError(t.exportNothing);
        return;
      }
      const sorted = byName(recipes, lang);
      const pictures = await loadPictures(sorted, 'thumb', api.getPictureBlob);
      downloadFile(recipesFile(fileEntries(sorted, tags, pictures), lang, t.exportTitle), fileName(t.exportTitle));
    } catch (err) {
      setError(errorMessage(t, err));
    } finally {
      setPreparing(false);
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="export-all-title">
      <h3 id="export-all-title" className="label">
        {t.exportAllTitle}
      </h3>
      <p className="hint">{t.exportAllHint}</p>
      <div className={styles.actions}>
        <button type="button" className="button secondary" disabled={busy} onClick={download}>
          {preparing ? t.preparingFile : t.exportAllButton}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
