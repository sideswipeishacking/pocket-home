/**
 * The 14 EU allergens (Regulation 1169/2011, Annex II) from German and English label text.
 * Matching is per word and catches German compounds ("Weizengrieß", "Vollmilchpulver",
 * "Haselnusskerne") while excluding look-alikes that are not allergens ("Buchweizen",
 * "Milchsäure", "Kakaobutter", "Kokosmilch", "Muskatnuss").
 */
import { fold } from './text';
import { EU_ALLERGENS, type Allergen } from './types';

type Rule = { include: RegExp; exclude?: RegExp };

const RULES: Record<Allergen, Rule> = {
  gluten: {
    include:
      /weizen|roggen|gerste|hafer|dinkel|kamut|khorasan|emmer|einkorn|grunkern|triticale|gluten|wheat|barley|^rye$|^oats?$|oatmeal|spelt|semolina|couscous|bulgur|malz/,
    exclude: /buchweizen|buckwheat|glutenfrei|glutenfree/,
  },
  crustaceans: {
    include:
      /krebs|garnele|shrimp|krabbe|hummer|languste|scampi|crustacea|prawn|^crabs?$|lobster|krill/,
  },
  eggs: {
    include:
      /^(ei|eier|egg|eggs)$|eigelb|eidotter|eiklar|eipulver|vollei|huhnerei|freilandei|bodenhaltungsei|eialbumin|^albumen$|eggs?(yolk|white|powder)?$/,
    exclude: /eggplant/,
  },
  fish: {
    include:
      /fisch|lachs|kabeljau|sardelle|sardine|makrele|hering|forelle|dorsch|scholle|zander|karpfen|anchovi|anchovy|^fish|salmon|tuna|^cod$|haddock|mackerel|herring|pollock|trout/,
    exclude: /tintenfisch/,
  },
  peanuts: { include: /erdnuss|peanut|groundnut|arachid/ },
  soy: { include: /soja|soya|^soy|edamame|^tofu$/ },
  milk: {
    include:
      /milch|^milk|sahne|rahm|obers|butter|kase|joghurt|jogurt|yoghurt|yogurt|quark|topfen|molke|laktose|lactose|kasein|casein|kefir|^ghee$|mozzarella|parmesan|ricotta|mascarpone|^skyr$|^cream$|cheese|^whey$|buttermilk/,
    exclude:
      /kokos|mandelmilch|hafermilch|sojamilch|reismilch|milchsaure|kakaobutter|erdnussbutter|sheabutter|mandelbutter|butterbohne|butternut/,
  },
  nuts: {
    include:
      /mandel|haselnuss|walnuss|cashew|kaschu|pekan|paranuss|pistazie|macadamia|queenslandnuss|almond|hazelnut|walnut|pecan|pistachio|^nuss$|^nusse$|^nuts?$|schalenfrucht/,
    exclude: /kokos|coconut|muskat|nutmeg|erdnuss|peanut|butternut/,
  },
  celery: { include: /sellerie|celery|celeriac/ },
  mustard: { include: /senf|mustard|moutarde/ },
  sesame: { include: /sesam|tahin/ },
  sulphites: {
    include: /sulfit|sulphit|schwefeldioxid|^e22[0-8]$/,
  },
  lupin: { include: /lupin/ },
  molluscs: {
    include:
      /weichtier|muschel|auster|tintenfisch|kalmar|sepia|oktopus|krake|mollus|mussel|oyster|squid|octopus|^clams?$|scallop|weinbergschnecke/,
  },
};

/** English two-word names that are not the allergen their second word suggests. */
const PHRASE_EXCLUSIONS =
  /(coconut|almond|oat|soy|soya|rice|cashew) milk|(cocoa|peanut|shea|nut) butter|lactic acid|milk thistle|cream of tartar|brazil nuts?/g;
const PHRASES: [RegExp, Allergen][] = [
  [/brazil nuts?/, 'nuts'],
  [/sulph?ur dioxide|sulfur dioxide/, 'sulphites'],
  [/\be\s?-?22[0-8]\b/, 'sulphites'],
  [/egg (yolk|white)/, 'eggs'],
];

/** Allergens named in a piece of label text. */
export function detectAllergens(text: string): Allergen[] {
  const folded = fold(text);
  const found = new Set<Allergen>();
  for (const [pattern, allergen] of PHRASES) if (pattern.test(folded)) found.add(allergen);
  const words = folded
    .replace(PHRASE_EXCLUSIONS, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  for (const word of words) {
    for (const allergen of EU_ALLERGENS) {
      const rule = RULES[allergen];
      if (rule.include.test(word) && !(rule.exclude && rule.exclude.test(word)))
        found.add(allergen);
    }
  }
  return EU_ALLERGENS.filter((a) => found.has(a));
}

const MAY_CONTAIN =
  /spuren|kann .{0,80}enthalten|konnen .{0,80}enthalten|may contain|traces? of|in einem betrieb|im betrieb|produced in a factory|made in a factory|in der gleichen produktionsstatte/;
const STATEMENT = /allergen|allergiehinweis|^\s*enthalt|contains\s*:|^\s*contains/;

/**
 * Split label text into sentences and sort allergen mentions into "contains" (an "Allergene:"
 * or "Enthält:" statement) and "may contain" ("Kann Spuren von … enthalten").
 */
export function allergenStatements(text: string): { contains: Allergen[]; mayContain: Allergen[] } {
  const contains = new Set<Allergen>();
  const mayContain = new Set<Allergen>();
  const sentences = text.split(/[.;!]\s+|\n/);
  for (const sentence of sentences) {
    const folded = fold(sentence);
    if (MAY_CONTAIN.test(folded)) {
      for (const a of detectAllergens(sentence)) mayContain.add(a);
    } else if (STATEMENT.test(folded)) {
      for (const a of detectAllergens(sentence.replace(/allergen\w*|allergiehinweis/gi, ' ')))
        contains.add(a);
    }
  }
  for (const a of contains) mayContain.delete(a);
  return {
    contains: EU_ALLERGENS.filter((a) => contains.has(a)),
    mayContain: EU_ALLERGENS.filter((a) => mayContain.has(a)),
  };
}
