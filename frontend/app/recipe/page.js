'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BackLink from '@/components/BackLink';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/Auth';
import { useLanguage } from '@/components/Language';
import HeartButton from '@/components/HeartButton';
import ConfirmDialog from '@/components/ConfirmDialog';
import RecipeAiTools from '@/components/RecipeAiTools';
import RecipePicture from '@/components/RecipePicture';
import RecipeTags from '@/components/RecipeTags';
import ShareDialog from '@/components/ShareDialog';
import { errorMessage, pickLanguage, strings } from '@/lib/i18n';
import { hasForeignScript } from '@/lib/foreignScript';
import { scaleIngredient } from '@/lib/scale';
import { stepIngredients } from '@/lib/stepIngredients';
import { keepScreenOn } from '@/lib/wakeLock';
import { recipeShareLink, recipeText, shareLink } from '@/lib/share';
import { downloadFile, fileEntries, fileName, loadPictures, recipeName, recipesFile } from '@/lib/exportFile';
import * as api from '@/lib/api';
import styles from './recipe.module.css';

// The amounts the ingredients can be shown at. Only for viewing, like a substitute: never saved.
const FACTORS = [
  { value: 0.5, label: '½×' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2×' },
  { value: 3, label: '3×' },
];

function RecipeView() {
  const { lang, setLang, t } = useLanguage();
  const router = useRouter();
  const id = Number(useSearchParams().get('id'));
  const [recipe, setRecipe] = useState(undefined); // undefined = loading, null = missing
  const [tags, setTags] = useState([]); // every tag the user has
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0); // bumped by "Try again"
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(null); // null | 'favorite' | 'delete'
  const [factor, setFactor] = useState(1);
  const [multiplyOpen, setMultiplyOpen] = useState(false);
  // Cooking mode: the screen stays on, lines cross off with a tap, and each step shows its
  // ingredients. Never saved; it ends when the page is left.
  const [cooking, setCooking] = useState(false);
  // Crossed-off lines, as 'i<index>' (ingredient) or 's<index>' (step). Kept while on this
  // page, so turning cooking mode off and on again by mistake loses nothing.
  const [crossed, setCrossed] = useState(() => new Set());
  // A guest's recipes are never sent anywhere, so public or private means nothing to them.
  // Public or private is changed in the edit form; this page only says which it is.
  const loggedIn = useAuth().status === 'user';
  const [error, setError] = useState('');
  const [choosingShare, setChoosingShare] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  // null | { copied: true } (the button says so for a moment)
  // | { failed: { value, multiline } } (copying failed: the link or text to copy by hand)
  const [shared, setShared] = useState(null);
  const shareField = useRef(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [found, loadedTags] = await Promise.all([api.getRecipe(id), api.getTags()]);
        if (cancelled) return;
        setRecipe(found);
        setTags(loadedTags);
      } catch (err) {
        if (!cancelled) setLoadError(err);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  useEffect(() => (cooking ? keepScreenOn() : undefined), [cooking]);

  useEffect(() => {
    if (!shared?.copied) return undefined;
    const timer = setTimeout(() => setShared(null), 3000);
    return () => clearTimeout(timer);
  }, [shared]);

  // The field is under the buttons, often below a phone's screen, so it is brought into view.
  useEffect(() => {
    if (!shared?.failed) return;
    shareField.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    shareField.current.select();
  }, [shared]);

  if (loadError) {
    return (
      <div role="alert">
        <p className="error">{errorMessage(t, loadError)}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className="button"
            onClick={() => {
              setLoadError(null);
              setAttempt(attempt + 1);
            }}
          >
            {t.retry}
          </button>
          <BackLink className="button secondary">{t.back}</BackLink>
        </div>
      </div>
    );
  }
  if (recipe === undefined) return <p>{t.loading}</p>;
  if (recipe === null) {
    return (
      <>
        <p>{t.notFound}</p>
        <BackLink className="button secondary">{t.back}</BackLink>
      </>
    );
  }

  const content = pickLanguage(recipe, lang);
  // Recipe text may be in the other language than the UI, so set direction on the text itself.
  const contentLang = content.translated ? lang : lang === 'en' ? 'he' : 'en';
  const contentDir = contentLang === 'he' ? 'rtl' : 'ltr';
  // When the shown text has letters of a third language, point to the AI tools that fix it:
  // translating from the other version (only if it exists and is clean) or scanning the link
  // again. Both need an account, so a guest never sees this.
  const otherLang = lang === 'en' ? 'he' : 'en';
  const canTranslateFromOther = content.translated && recipe[otherLang].name && !hasForeignScript(recipe[otherLang]);
  const showForeignNotice = loggedIn && hasForeignScript(content) && (canTranslateFromOther || recipe.link);
  // Each step's ingredients, with the amounts as multiplied above, shown in cooking mode.
  const ingredientsByStep = cooking ? stepIngredients(content.ingredients, content.steps) : [];
  const canCook = content.ingredients.length > 0 || content.steps.length > 0;

  function toggleCrossed(key) {
    setCrossed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // In cooking mode a line is a button that crosses it off; otherwise plain text.
  function crossable(key, children) {
    if (!cooking) return children;
    return (
      <button type="button" className={styles.crossButton} aria-pressed={crossed.has(key)} onClick={() => toggleCrossed(key)}>
        {children}
      </button>
    );
  }

  function crossedClass(key) {
    return cooking && crossed.has(key) ? styles.crossed : undefined;
  }

  async function remove() {
    setConfirmingDelete(false);
    setBusy('delete');
    setError('');
    try {
      await api.deleteRecipe(recipe.id);
      router.push('/');
    } catch (err) {
      setError(errorMessage(t, err));
      setBusy(null);
    }
  }


  // 'link': a link to Browse, for someone who uses the app. 'text': the recipe as it is
  // shown, with headings in the text's own language, for anyone.
  // 'file': both languages, the picture and the details, as one HTML file to keep or print.
  async function share(kind) {
    setChoosingShare(false);
    setShared(null);
    if (kind === 'file') {
      setSavingFile(true);
      setError('');
      try {
        const pictures = await loadPictures([recipe], 'url', api.getPictureBlob);
        const name = recipeName(recipe, lang);
        downloadFile(recipesFile(fileEntries([recipe], tags, pictures), lang, name), fileName(name));
      } catch (err) {
        setError(errorMessage(t, err));
      } finally {
        setSavingFile(false);
      }
      return;
    }
    const item =
      kind === 'link'
        ? { title: content.name, text: t.shareText(content.name), url: recipeShareLink(window.location.origin, content.name) }
        : { title: content.name, text: recipeText(content, strings[contentLang], recipe) };
    try {
      const result = await shareLink(item);
      if (result === 'copied') setShared({ copied: true });
    } catch {
      setShared({ failed: { value: item.url ?? item.text, multiline: !item.url } });
    }
  }

  // The heart changes at once and changes back if saving fails.
  async function toggleFavorite() {
    const favorite = !recipe.favorite;
    setBusy('favorite');
    setError('');
    setRecipe({ ...recipe, favorite });
    try {
      await api.setFavorite(recipe.id, favorite);
    } catch (err) {
      setRecipe({ ...recipe, favorite: !favorite });
      setError(errorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className={styles.recipe}>
      <BackLink className={styles.back}>
        <span aria-hidden="true" className={styles.arrow}>←</span> {t.back}
      </BackLink>

      {showForeignNotice && (
        <div className={styles.notice} role="note">
          <p className={styles.noticeText}>
            {t.foreignText}{' '}
            {canTranslateFromOther ? t.foreignTranslate : t.foreignRescanOnly}
            {canTranslateFromOther && recipe.link && ` ${t.foreignRescan}`}
          </p>
          {canTranslateFromOther && (
            <button type="button" className="button secondary" onClick={() => setLang(otherLang)}>
              {t.switchToOther}
            </button>
          )}
        </div>
      )}

      <header className={styles.head} lang={contentLang} dir={contentDir}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{content.name}</h1>
          <HeartButton active={recipe.favorite} disabled={busy !== null} onClick={toggleFavorite} />
        </div>
        <div className={styles.metaRow}>
          <p className={styles.sourceRow}>
            {t.sourceLink}:{' '}
            {recipe.link ? (
              <a href={recipe.link} target="_blank" rel="noopener noreferrer" className={styles.source}>
                {new URL(recipe.link).hostname} ↗
              </a>
            ) : (
              <span>{recipe.fromPhoto ? t.photoSource : t.manualSource}</span>
            )}
          </p>
          {recipe.author && (
            <p className={styles.sourceRow}>
              {t.author}: <bdi>{recipe.author}</bdi>
            </p>
          )}
          {loggedIn && (
            <span className={styles.visibilityLabel}>{recipe.public ? t.publicLabel : `🔒 ${t.privateLabel}`}</span>
          )}
        </div>
      </header>

      {recipe.picture && <RecipePicture picture={recipe.picture} name={content.name} />}

      <RecipeTags
        recipe={recipe}
        allTags={tags}
        onChange={(saved) => {
          // Only the tags are taken, so a heart tapped meanwhile isn't undone.
          setRecipe((current) => ({ ...current, tagIds: saved.recipe.tagIds }));
          setTags(saved.tags);
        }}
      />

      {!content.translated && <p className={styles.notice}>{t.notTranslated}</p>}

      <section className={styles.card}>
        <h2 className={styles.ingredientsTitle}>
          {t.ingredients}
          {factor !== 1 && <span className={styles.factorBadge} dir="ltr">{FACTORS.find((f) => f.value === factor).label}</span>}
        </h2>
        {factor !== 1 && <p className={styles.multipliedNote}>{t.multipliedNote}</p>}
        <ul className={styles.ingredients} lang={contentLang} dir={contentDir}>
          {content.ingredients.map((item, i) => (
            <li key={i} className={crossedClass(`i${i}`)}>{crossable(`i${i}`, scaleIngredient(item, factor))}</li>
          ))}
        </ul>
        {/* Rarely used, so it waits quietly under the list until asked for. */}
        {content.ingredients.length > 0 && !multiplyOpen && (
          <button type="button" className={`button secondary ${styles.multiplyOpen}`} onClick={() => setMultiplyOpen(true)}>
            × {t.multiplyAmounts}
          </button>
        )}
        {multiplyOpen && (
          <div className={styles.multiply} role="group" aria-label={t.multiplyAmounts}>
            <span className={styles.multiplyLabel}>{t.multiplyAmounts}:</span>
            {FACTORS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className={`${styles.factor} ${factor === value ? styles.factorActive : ''}`}
                aria-pressed={factor === value}
                onClick={() => setFactor(value)}
              >
                <span dir="ltr">{label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className={styles.card}>
        <h2>{t.instructions}</h2>
        <ol className={styles.steps} lang={contentLang} dir={contentDir}>
          {content.steps.map((step, i) => (
            <li key={i} className={crossedClass(`s${i}`)}>
              <div className={styles.step}>
                {crossable(`s${i}`, (
                  <>
                    {step}
                    {/* Spans, not a list: a button may hold only text. */}
                    {cooking && ingredientsByStep[i].length > 0 && (
                      <span className={styles.stepIngredients}>
                        {ingredientsByStep[i].map((index) => (
                          <span key={index} className={styles.stepIngredient}>
                            {scaleIngredient(content.ingredients[index], factor)}
                          </span>
                        ))}
                      </span>
                    )}
                  </>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {canCook && (
        <div className={styles.cooking}>
          <button
            type="button"
            className={`button ${cooking ? 'secondary' : ''} ${styles.cookingButton}`}
            aria-pressed={cooking}
            onClick={() => setCooking(!cooking)}
          >
            {cooking ? t.stopCooking : `🍳 ${t.startCooking}`}
          </button>
          {cooking && <p className={styles.cookingHint} role="status">{t.cookingHint}</p>}
        </div>
      )}

      {(recipe.calories !== null || recipe.protein !== null) && (
        <section className={styles.card}>
          <h2>{t.nutrition}</h2>
          <ul className={styles.nutrition}>
            {recipe.calories !== null && <li>{t.caloriesValue(recipe.calories)}</li>}
            {recipe.protein !== null && <li>{t.proteinValue(recipe.protein)}</li>}
          </ul>
          <p className={styles.nutritionNote}>{t.nutritionAiNote}</p>
        </section>
      )}

      <RecipeAiTools
        recipe={recipe}
        lang={lang}
        // Only the saved text and numbers are taken, so a heart tapped meanwhile isn't undone.
        onSaved={(saved) => setRecipe((current) => ({ ...current, en: saved.en, he: saved.he, calories: saved.calories, protein: saved.protein }))}
      />

      {error && <p className="error" role="alert">{error}</p>}

      <div className={styles.actions}>
        <Link href={`/recipe/edit?id=${recipe.id}`} className="button">{t.edit}</Link>
        {loggedIn && (
          <button type="button" className="button secondary" disabled={savingFile} onClick={() => setChoosingShare(true)}>
            <span aria-live="polite" className={styles.nowrap}>
              {savingFile ? t.preparingFile : shared?.copied ? `${t.linkCopied} ✓` : t.share}
            </span>
          </button>
        )}
        <button type="button" className="button danger" disabled={busy !== null} onClick={() => setConfirmingDelete(true)}>
          {busy === 'delete' ? t.deleting : t.delete}
        </button>
      </div>

      {shared?.failed && (
        <div className={styles.shareNote} role="alert">
          <p>{t.errShareCopy}</p>
          {shared.failed.multiline ? (
            <textarea
              ref={shareField}
              className="field"
              readOnly
              rows={8}
              lang={contentLang}
              dir={contentDir}
              value={shared.failed.value}
              aria-label={t.shareCopyLabel}
              onFocus={(event) => event.currentTarget.select()}
            />
          ) : (
            <input
              ref={shareField}
              className="field"
              readOnly
              dir="ltr"
              value={shared.failed.value}
              aria-label={t.shareCopyLabel}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
        </div>
      )}

      {choosingShare && (
        <ShareDialog linkAllowed={recipe.public} onPick={share} onCancel={() => setChoosingShare(false)} />
      )}

      {confirmingDelete && (
        <ConfirmDialog
          message={loggedIn ? t.confirmDeleteRecipeBin : t.confirmDeleteRecipe}
          confirmLabel={t.delete}
          onConfirm={remove}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </article>
  );
}

export default function RecipePage() {
  return (
    <Suspense fallback={null}>
      <RecipeView />
    </Suspense>
  );
}
