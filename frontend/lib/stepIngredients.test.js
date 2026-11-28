import { describe, expect, it } from 'vitest';
import { stepIngredients } from './stepIngredients';

describe('stepIngredients', () => {
  it('finds the ingredients each step names', () => {
    const ingredients = ['2 cups all-purpose flour', '1 tsp salt', '3 eggs', '200 ml milk'];
    const steps = ['Mix the flour and salt.', 'Beat in the eggs one at a time.', 'Bake for 20 minutes.'];
    expect(stepIngredients(ingredients, steps)).toEqual([[0, 1], [2], []]);
  });

  it('matches singular and plural, in English and Hebrew', () => {
    expect(stepIngredients(['2 tomatoes', '1 onion'], ['Dice the tomato and the onions.'])).toEqual([[0, 1]]);
    expect(stepIngredients(['2 בצלים', '3 עגבניות', 'ביצה'], ['קוצצים את הבצל ואת העגבנייה, ומוסיפים את הביצים.']))
      .toEqual([[0, 1, 2]]);
  });

  it('reads Hebrew words with prefixes joined to them', () => {
    expect(stepIngredients(['2 כוסות קמח', '3 כפות שמן', 'כוס מים'], ['מערבבים את הקמח עם המים ובשמן.']))
      .toEqual([[0, 1, 2]]);
  });

  it('never matches by units, amounts or how the ingredient is cut', () => {
    expect(stepIngredients(['2 cups sugar', '1 onion, finely chopped'], ['Add 2 cups of water.', 'Add the chopped parsley.']))
      .toEqual([[], []]);
    expect(stepIngredients(['שתי כוסות סוכר'], ['שמים כוס מים בסיר.'])).toEqual([[]]);
  });

  it('keeps the longer name when a shorter one matched only part of it', () => {
    const ingredients = ['1 cup milk', '1 can coconut milk'];
    expect(stepIngredients(ingredients, ['Pour in the coconut milk.'])).toEqual([[1]]);
    expect(stepIngredients(ingredients, ['Warm the milk.'])).toEqual([[0, 1]]);
  });

  it('skips labels and brackets', () => {
    expect(stepIngredients(['For the sauce: 2 tbsp butter (or margarine)'], ['Melt the sauce butter.', 'Use margarine.']))
      .toEqual([[0], []]);
  });

  it('leaves out a line with no amount that the step already says in full', () => {
    expect(stepIngredients(['2 כוסות קמח', 'מלח', 'פלפל שחור'], ['מערבבים את הקמח, המלח והפלפל השחור.']))
      .toEqual([[0]]);
    expect(stepIngredients(['Salt and pepper'], ['Season with salt and pepper.'])).toEqual([[]]);
    // Something the step doesn't say is still worth showing.
    expect(stepIngredients(['Salt to taste', 'Pinch of pepper', 'פלפל שחור'], ['Add salt, pepper.', 'מוסיפים פלפל.']))
      .toEqual([[0, 1], [2]]);
  });

  it('handles empty lists', () => {
    expect(stepIngredients([], ['Mix.'])).toEqual([[]]);
    expect(stepIngredients(['1 egg'], [])).toEqual([]);
  });
});
