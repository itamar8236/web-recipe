import { describe, expect, it } from 'vitest';
import { byName, escapeHtml, fileEntries, fileName, loadPictures, recipesFile, toDataUri } from './exportFile';

const recipe = (fields = {}) => ({
  id: 1,
  tagIds: [],
  link: '',
  fromPhoto: false,
  calories: null,
  protein: null,
  author: '',
  picture: null,
  en: { name: 'Pancakes', ingredients: ['2 eggs', '1 cup flour'], steps: ['Mix.', 'Fry.'] },
  he: { name: '', ingredients: [], steps: [] },
  ...fields,
});

const jpeg = (bytes = [1, 2, 3]) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });

describe('escapeHtml', () => {
  it('escapes every character that could start markup or end an attribute', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;',
    );
  });

  it('turns null and undefined into an empty string', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });
});

describe('recipesFile', () => {
  it('escapes the recipe text, the author and the tags', () => {
    const html = recipesFile(
      [{ recipe: recipe({ author: '<b>Chef</b>', en: { name: '<img src=x onerror=alert(1)>', ingredients: ['a < b'], steps: ['"go"'] } }), tagNames: ['<i>tag</i>'], picture: null }],
      'en',
      'Title',
    );
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>Chef');
    expect(html).not.toContain('<i>tag');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('a &lt; b');
  });

  it('links only a web source, never a script', () => {
    const web = recipesFile([{ recipe: recipe({ link: 'https://youtu.be/a?b=1&c=2' }), tagNames: [], picture: null }], 'en', 'T');
    expect(web).toContain('href="https://youtu.be/a?b=1&amp;c=2"');
    const script = recipesFile([{ recipe: recipe({ link: 'javascript:alert(1)' }), tagNames: [], picture: null }], 'en', 'T');
    expect(script).not.toContain('javascript:');
    expect(script).toContain('Added manually');
  });

  it('includes both languages when written, each in its own direction, the app language first', () => {
    const both = recipe({ he: { name: 'פנקייק', ingredients: ['2 ביצים'], steps: ['לערבב.'] } });
    const html = recipesFile([{ recipe: both, tagNames: [], picture: null }], 'he', 'T');
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('<section class="language" lang="he" dir="rtl"><h2>פנקייק</h2><h3>מצרכים</h3>');
    expect(html).toContain('<section class="language" lang="en" dir="ltr"><h2>Pancakes</h2><h3>Ingredients</h3>');
    expect(html.indexOf('פנקייק')).toBeLessThan(html.indexOf('Pancakes'));
  });

  it('leaves out a language that is not written', () => {
    const html = recipesFile([{ recipe: recipe(), tagNames: [], picture: null }], 'en', 'T');
    expect(html).not.toContain('lang="he" dir="rtl"><h2>');
  });

  it('shows the author, source, tags, calories and protein', () => {
    const html = recipesFile(
      [{ recipe: recipe({ author: 'Ana', fromPhoto: true, calories: 320, protein: 12 }), tagNames: ['Breakfast', 'Quick'], picture: null }],
      'en',
      'T',
    );
    expect(html).toContain('<bdi>Ana</bdi>');
    expect(html).toContain('From a photo');
    expect(html).toContain('<bdi>Breakfast</bdi>, <bdi>Quick</bdi>');
    expect(html).toContain('320 kcal · 12 g protein');
  });

  it('embeds the picture when there is one', () => {
    const html = recipesFile([{ recipe: recipe(), tagNames: [], picture: 'data:image/jpeg;base64,AQID' }], 'en', 'T');
    expect(html).toContain('<img src="data:image/jpeg;base64,AQID" alt="Pancakes">');
  });

  it('adds a table of contents only for more than one recipe', () => {
    const one = recipesFile([{ recipe: recipe(), tagNames: [], picture: null }], 'en', 'My recipes');
    expect(one).not.toContain('<nav>');
    const two = recipesFile(
      [
        { recipe: recipe(), tagNames: [], picture: null },
        { recipe: recipe({ id: 2, en: { name: 'Soup', ingredients: [], steps: [] } }), tagNames: [], picture: null },
      ],
      'en',
      'My recipes',
    );
    expect(two).toContain('<nav><h2>Contents</h2><ol><li><a href="#recipe-1"><bdi>Pancakes</bdi></a></li><li><a href="#recipe-2"><bdi>Soup</bdi></a></li></ol></nav>');
    expect(two).toContain('<article id="recipe-2">');
  });
});

describe('fileName', () => {
  it('removes characters a file name cannot have', () => {
    expect(fileName('Mom\'s "best" cake: v2/3?')).toBe("Mom's best cake v2 3.html");
  });

  it('keeps Hebrew and falls back when nothing is left', () => {
    expect(fileName('עוגת שוקולד')).toBe('עוגת שוקולד.html');
    expect(fileName('???')).toBe('recipe.html');
  });
});

describe('toDataUri', () => {
  it('encodes a picture', async () => {
    expect(await toDataUri(jpeg())).toBe('data:image/jpeg;base64,AQID');
  });

  it('refuses anything that is not a picture', async () => {
    expect(await toDataUri(new Blob(['<svg onload=alert(1)>'], { type: 'image/svg+xml' }))).toBeNull();
    expect(await toDataUri(new Blob(['x'], { type: 'text/html' }))).toBeNull();
  });
});

describe('loadPictures', () => {
  it('skips a picture that fails to load and keeps the rest', async () => {
    const recipes = [
      recipe({ id: 1, picture: { url: '/p/1', thumb: '/p/1&size=thumb' } }),
      recipe({ id: 2, picture: { url: '/p/2', thumb: '/p/2&size=thumb' } }),
      recipe({ id: 3 }),
    ];
    const getBlob = async (url) => {
      if (url === '/p/2') throw new Error('network');
      return jpeg();
    };
    const pictures = await loadPictures(recipes, 'url', getBlob);
    expect([...pictures.keys()]).toEqual([1]);
  });
});

describe('fileEntries and byName', () => {
  it('names the tags and attaches the pictures', () => {
    const entries = fileEntries([recipe({ tagIds: [2, 9] })], [{ id: 2, name: 'Sweet' }], new Map([[1, 'data:x']]));
    expect(entries[0].tagNames).toEqual(['Sweet']);
    expect(entries[0].picture).toBe('data:x');
  });

  it('sorts by the name in the app language, falling back to the other', () => {
    const a = recipe({ id: 1, en: { name: 'Zucchini', ingredients: [], steps: [] } });
    const b = recipe({ id: 2, en: { name: '', ingredients: [], steps: [] }, he: { name: 'Apple', ingredients: [], steps: [] } });
    expect(byName([a, b], 'en').map((r) => r.id)).toEqual([2, 1]);
  });
});
