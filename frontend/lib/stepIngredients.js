// Finds which ingredient lines each step uses, by the ingredients' names in the step's text,
// so the recipe page can show them (with their amounts) under the step. Plain code, not a
// model, like lib/scale.js: instant, free, works for guests. It is a best effort; what it
// gets wrong is listed in docs/internals/08_web-ui.md → Known gaps.
import { isUnit, scaleIngredient } from './scale';

// Words in an ingredient line that are not its name: amounts in words, how it's cut or
// measured, and the small words between. A line left with no other word is never matched.
const NOT_NAMES = new Set([
  'a', 'an', 'the', 'of', 'and', 'or', 'for', 'to', 'with', 'into', 'in', 'on', 'about', 'plus',
  'minus', 'one', 'two', 'three', 'four', 'half', 'quarter', 'taste', 'optional', 'needed',
  'more', 'some', 'little', 'few', 'extra', 'serving', 'garnish', 'large', 'small', 'medium',
  'big', 'fresh', 'freshly', 'whole', 'ripe', 'finely', 'roughly', 'thinly', 'chopped',
  'diced', 'sliced', 'minced', 'grated', 'ground', 'crushed', 'peeled', 'cut', 'cubes',
  'pieces', 'melted', 'softened', 'room', 'temperature', 'cold', 'warm', 'hot', 'boiling',
  'cooked', 'raw', 'dried', 'frozen', 'level', 'heaped', 'heaping', 'rounded', 'scant',
  'generous', 'divided', 'packed', 'beaten', 'lightly', 'well', 'good', 'quality', 'like',
  'such', 'as', 'any', 'kind', 'your', 'favorite', 'from', 'at', 'least', 'approx', 'all',
  'purpose', 'dusting', 'sifted', 'brushing', 'frying', 'greasing', 'topping', 'other',
  'של', 'או', 'עם', 'ועוד', 'פחות', 'לפי', 'הטעם', 'טעם', 'רשות', 'לא', 'חובה', 'קצת',
  'מעט', 'כ', 'כמה', 'אחד', 'אחת', 'שני', 'שתי', 'שתיים', 'שניים', 'שלוש', 'שלושה', 'ארבע',
  'ארבעה', 'חצי', 'רבע', 'שליש', 'וחצי', 'ורבע', 'ושליש', 'גדול', 'גדולה', 'גדולים',
  'גדולות', 'קטן', 'קטנה', 'קטנים', 'קטנות', 'בינוני', 'בינונית', 'בינוניים', 'בינוניות',
  'טרי', 'טרייה', 'טריים', 'טריות', 'קצוץ', 'קצוצה', 'קצוצים', 'קצוצות', 'דק', 'דקה',
  'דקים', 'גס', 'גסה', 'מגורר', 'מגוררת', 'מגוררים', 'פרוס', 'פרוסה', 'פרוסים', 'חתוך',
  'חתוכה', 'חתוכים', 'לקוביות', 'לפרוסות', 'לרצועות', 'קוביות', 'מומס', 'מומסת', 'רכה',
  'רך', 'קר', 'קרה', 'קרים', 'חם', 'חמה', 'חמים', 'פושרים', 'רותחים', 'בטמפרטורת', 'החדר',
  'שטוחה', 'שטוחות', 'גדושה', 'גדושות', 'מלאה', 'מלאות', 'נדיב', 'להגשה', 'לקישוט',
  'לטיגון', 'להברשה', 'לציפוי', 'לפיזור', 'כתוש', 'כתושה', 'טחון', 'טחונה', 'מבושל',
  'מבושלת', 'קפוא', 'קפואה', 'יבש', 'יבשה', 'יבשים', 'מקולף', 'מקולפת', 'מקולפים', 'מסוג',
]);

// Hebrew joins "and", "the", "in", "to", "from" and "as" to the word ("והקמח", "לבצל").
// "ש" isn't taken off: "ושמים" (and put) would become water.
// lib/scale.js counts eggs like a unit, but here they are the ingredient.
const EGGS = new Set(['egg', 'eggs', 'yolk', 'yolks', 'ביצה', 'ביצים', 'חלמון', 'חלמונים', 'חלבון', 'חלבונים']);

const HEBREW_PREFIX = /^ו?(?:מה|[הבלמכ])?/;
const WORD = /[\p{L}'׳"״]+/gu;
const HEBREW = /[֐-׿]/;

function words(text) {
  return (text.match(WORD) ?? []).map((word) => word.replace(/^['׳"״]+|['׳"״]+$/g, '').toLowerCase());
}

// The forms one word may take: without its prefixes and its plural or feminine ending, so
// "בצלים" meets "הבצל", "עגבניות" meets "עגבנייה" and "tomatoes" meets "tomato".
function stems(word) {
  const forms = new Set();
  const bases = HEBREW.test(word)
    ? [word, word.replace(HEBREW_PREFIX, '')]
    : [word];
  for (const base of bases) {
    const endings = HEBREW.test(base) ? ['יות', 'ים', 'ות', 'ה', 'ת'] : ['es', 's'];
    const cut = endings.filter((ending) => base.endsWith(ending)).map((ending) => base.slice(0, -ending.length));
    for (const form of [base, ...cut]) {
      const stem = form.replace(/יי/g, 'י');
      if (stem.length >= 3) forms.add(stem);
    }
  }
  return forms;
}

// The words that name the ingredient: no label ("For the sauce:"), no brackets, units,
// amounts or the words above.
function nameWords(line) {
  const text = line.replace(/^[^:\d]{1,40}:/, '').replace(/\([^)]*\)/g, ' ');
  return words(text).filter((word) => word.length >= 3 && (EGGS.has(word) || !isUnit(word)) && !NOT_NAMES.has(word));
}

// A line with no amount whose every word the step already says ("salt" in "add the flour and
// the salt") would only repeat the step, so it isn't shown. An amount is whatever the
// multiplier would change, so "pinch of salt" counts; any other word ("to taste") is new.
const SMALL_WORDS = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'with', 'של', 'או', 'עם']);

function addsNothing(line, stepStems) {
  if (scaleIngredient(line, 2) !== line) return false;
  const stepForms = new Set(stepStems.flatMap((forms) => [...forms]));
  return words(line)
    .filter((word) => !SMALL_WORDS.has(word))
    .every((word) => [...stems(word)].some((form) => stepForms.has(form)));
}

// For each step, the indexes of the ingredient lines it names, in the list's order. When two
// lines match, one through words the other also matched ("milk" in "coconut milk"), only the
// longer name is kept. A line that adds nothing to the step is left out.
export function stepIngredients(ingredients, steps) {
  const names = ingredients.map((line) => nameWords(line).map(stems));
  return steps.map((step) => {
    const stepStems = words(step).map(stems);
    const matches = names.map((name) => {
      const matched = new Set();
      stepStems.forEach((forms, position) => {
        if (name.some((wordForms) => [...wordForms].some((form) => forms.has(form)))) matched.add(position);
      });
      return matched;
    });
    return matches
      .map((matched, index) => ({ matched, index }))
      .filter(({ matched }) => matched.size > 0)
      .filter(({ matched, index }) => !matches.some((other, otherIndex) =>
        otherIndex !== index && other.size > matched.size && [...matched].every((p) => other.has(p))))
      .filter(({ index }) => !addsNothing(ingredients[index], stepStems))
      .map(({ index }) => index);
  });
}
