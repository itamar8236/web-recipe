// Recipes saved as one HTML file that opens on any phone or computer with no app: the CSS is
// inside it and the pictures are data URIs, so it needs nothing else, now or years later.
// Recipe text is user and model input, so every piece of it is escaped here.

import { strings } from './i18n';

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

// Only a web link becomes a link: anything else (javascript:, data:) would run or open
// something when tapped in the file.
const isWebLink = (link) => /^https?:\/\//i.test(link ?? '');

const dirOf = (lang) => (lang === 'he' ? 'rtl' : 'ltr');

// The app's language first, then the other, each only when written.
function writtenLanguages(recipe, lang) {
  const order = lang === 'he' ? ['he', 'en'] : ['en', 'he'];
  return order.filter((code) => recipe[code]?.name);
}

// The name in the app's language, or the other one when that isn't written.
export function recipeName(recipe, lang) {
  return recipe[lang]?.name || recipe[lang === 'he' ? 'en' : 'he']?.name || '';
}

// One language's text, with its headings in that language, whatever the app's is.
function languageBlock(content, code) {
  const labels = strings[code];
  const list = (tag, items) => `<${tag}>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</${tag}>`;
  return [
    `<section class="language" lang="${code}" dir="${dirOf(code)}">`,
    `<h2>${escapeHtml(content.name)}</h2>`,
    content.ingredients.length ? `<h3>${escapeHtml(labels.ingredients)}</h3>${list('ul', content.ingredients)}` : '',
    content.steps.length ? `<h3>${escapeHtml(labels.instructions)}</h3>${list('ol', content.steps)}` : '',
    '</section>',
  ].join('');
}

// What both languages share (author, source, tags, calories and protein), once, in the
// app's language.
function details(recipe, tagNames, t) {
  const rows = [];
  const row = (label, value) => rows.push(`<p><strong>${escapeHtml(label)}:</strong> ${value}</p>`);
  if (recipe.author) row(t.author, `<bdi>${escapeHtml(recipe.author)}</bdi>`);
  if (isWebLink(recipe.link)) {
    row(t.sourceLink, `<a href="${escapeHtml(recipe.link)}" dir="ltr">${escapeHtml(recipe.link)}</a>`);
  } else {
    row(t.sourceLink, escapeHtml(recipe.fromPhoto ? t.photoSource : t.manualSource));
  }
  if (tagNames.length) row(t.tags, tagNames.map((name) => `<bdi>${escapeHtml(name)}</bdi>`).join(', '));
  const nutrition = [
    recipe.calories != null && t.caloriesValue(recipe.calories),
    recipe.protein != null && t.proteinValue(recipe.protein),
  ].filter(Boolean);
  if (nutrition.length) row(t.nutrition, `${escapeHtml(nutrition.join(' · '))} <small>(${escapeHtml(t.nutritionAiNote)})</small>`);
  return `<div class="details">${rows.join('')}</div>`;
}

function recipeArticle(recipe, { anchor, tagNames, picture }, lang) {
  const t = strings[lang];
  const name = recipeName(recipe, lang);
  return [
    `<article id="${anchor}">`,
    picture ? `<img src="${escapeHtml(picture)}" alt="${escapeHtml(name)}">` : '',
    ...writtenLanguages(recipe, lang).map((code) => languageBlock(recipe[code], code)),
    details(recipe, tagNames, t),
    '</article>',
  ].join('');
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;padding:16px;font:17px/1.55 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#2b2622;background:#fffaf3}
main{max-width:720px;margin:0 auto}
h1{font-size:26px;margin:0 0 16px}
h2{font-size:22px;margin:0 0 8px;color:#8a3b12}
h3{font-size:17px;margin:14px 0 4px}
ul,ol{margin:0;padding-inline-start:24px}
li{margin:3px 0}
a{color:#8a3b12;word-break:break-all}
img{display:block;max-width:100%;height:auto;max-height:420px;object-fit:contain;border-radius:12px;margin:0 auto 14px}
article{background:#fff;border:1px solid #eadfcf;border-radius:16px;padding:18px;margin-bottom:20px}
.language+.language{margin-top:20px;padding-top:16px;border-top:1px dashed #eadfcf}
.details{margin-top:18px;padding-top:12px;border-top:1px solid #eadfcf;font-size:15px}
.details p{margin:4px 0}
small{color:#6b6158}
nav{background:#fff;border:1px solid #eadfcf;border-radius:16px;padding:14px 18px;margin-bottom:20px}
nav h2{font-size:18px;color:inherit}
nav a{word-break:normal}
@media print{
body{background:#fff;padding:0}
article,nav{border:0;padding:0;border-radius:0}
article+article{break-before:page}
nav{break-after:page}
li,img{break-inside:avoid}
a{color:inherit}
}`;

// The whole file. `entries` are [{ recipe, tagNames, picture }], `picture` a data URI or
// null. More than one recipe gets a table of contents, linking to each, at the top.
export function recipesFile(entries, lang, title) {
  const t = strings[lang];
  const anchored = entries.map((entry, i) => ({ ...entry, anchor: `recipe-${i + 1}` }));
  const contents =
    anchored.length > 1
      ? `<nav><h2>${escapeHtml(t.exportContents)}</h2><ol>${anchored
          .map(({ recipe, anchor }) => `<li><a href="#${anchor}"><bdi>${escapeHtml(recipeName(recipe, lang))}</bdi></a></li>`)
          .join('')}</ol></nav>`
      : '';
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}" dir="${dirOf(lang)}">`,
    '<head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${STYLE}</style></head>`,
    '<body><main>',
    anchored.length > 1 ? `<h1>${escapeHtml(title)}</h1>` : '',
    contents,
    ...anchored.map((entry) => recipeArticle(entry.recipe, entry, lang)),
    '</main></body></html>',
  ].join('\n');
}

// A name every phone and computer accepts for a file: no characters Windows forbids, not too long.
export function fileName(name) {
  const clean = String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return `${clean || 'recipe'}.html`;
}

// The picture types a browser shows; anything else from the server isn't put in the file.
const PICTURE_TYPE = /^image\/(jpeg|png|webp|gif)$/;

// A Blob as a data URI. Built from its bytes (not FileReader), so it works in tests too.
export async function toDataUri(blob) {
  if (!PICTURE_TYPE.test(blob.type)) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

// Every recipe's picture as a data URI, by recipe id: `size` 'url' (full) or 'thumb'. A
// picture that fails to load is left out, and the file is made without it.
export async function loadPictures(recipes, size, getBlob) {
  const pictures = new Map();
  await Promise.all(
    recipes
      .filter((recipe) => recipe.picture?.[size])
      .map(async (recipe) => {
        try {
          const uri = await toDataUri(await getBlob(recipe.picture[size]));
          if (uri) pictures.set(recipe.id, uri);
        } catch {
          // The rest of the file is still worth having.
        }
      }),
  );
  return pictures;
}

// The recipes as entries for recipesFile, with their tag names and pictures.
export function fileEntries(recipes, tags, pictures) {
  const tagName = new Map(tags.map((tag) => [tag.id, tag.name]));
  return recipes.map((recipe) => ({
    recipe,
    tagNames: (recipe.tagIds ?? []).map((id) => tagName.get(id)).filter(Boolean),
    picture: pictures.get(recipe.id) ?? null,
  }));
}

// Sorted by name, in the app's language, for the table of contents.
export function byName(recipes, lang) {
  return [...recipes].sort((a, b) => recipeName(a, lang).localeCompare(recipeName(b, lang), lang));
}

// Hands the file to the browser as a download.
export function downloadFile(html, name) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // A moment later, since some browsers start reading the file only after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
