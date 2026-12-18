/**
 * Picks the library sprite for a product from its name, in English and German.
 *
 * How a match is chosen (deterministic, no I/O):
 * 1. Text is folded: lower case, ß → ss, ä/ö/ü → ae/oe/ue, other accents dropped, anything that
 *    is not a letter or digit becomes a space. Keywords are folded the same way, and keywords
 *    with an umlaut also match the plain-vowel spelling ("Kase", "Gemuse").
 * 2. Keywords match inside words, so compounds work ("Bio-Vollmilch" → milk, "Freilandeier" →
 *    eggs). A '|' at the start or end of a keyword pins it to a word boundary ("|ei|", "eis|").
 * 3. Among the hits, a product word beats a flavour word (keywords marked weak: fruit, herbs
 *    and flavours, so "Apfelsaft" is juice and "Spülmittel Zitrone" washing-up liquid). Then
 *    the hit that ends furthest right wins, because German compounds and English phrases put
 *    the thing itself last ("Erdnussbutter", "chocolate ice cream"); then the longer keyword.
 * 4. Words before "in", "mit", "with" and similar win over words after them ("Thunfisch in
 *    Öl" is tuna, "Kekse mit Schokolade" biscuits).
 * 5. The name is searched first, then the longer pack name, then the brand.
 * 6. Frozen products swap fresh vegetables for the frozen vegetable bag.
 */
import type { LabelName } from './art/palette';
import type { SpriteId } from './library';

type Rule = {
  sprite: SpriteId;
  words: readonly string[];
  /** Flavour or ingredient words: lose against any product word in the same text. */
  weak?: boolean;
  /** Label colour for these words (e.g. an orange can for Fanta). */
  label?: LabelName;
};

/**
 * The keyword table. Order does not matter; see the rules above. Keep words lower case and
 * spelt with umlauts where German has them.
 */
export const RULES: readonly Rule[] = [
  // Dairy and eggs -------------------------------------------------------------------------
  {
    sprite: 'milk',
    words: [
      'milch',
      'milk',
      '|obers',
      'schlagobers',
      'kaffeeobers',
      'sahne',
      'schlagrahm',
      '|cream|',
      'kakaodrink',
      'haferdrink',
      'sojadrink',
      'mandeldrink',
      'reisdrink',
      'lait',
    ],
  },
  {
    sprite: 'yoghurt',
    words: [
      'joghurt',
      'jogurt',
      'yoghurt',
      'yogurt',
      'yoghourt',
      'skyr',
      'topfen',
      'quark',
      'sauerrahm',
      'sour cream',
      'crème fraîche',
      'creme fraiche',
      'pudding',
      'kefir',
      'dessert',
    ],
  },
  { sprite: 'butter', words: ['butter', 'margarine', '|rama|', 'ghee'] },
  {
    sprite: 'cheese',
    words: [
      'käse',
      'cheese',
      'gouda',
      'emmentaler',
      'edamer',
      'mozzarella',
      'parmesan',
      'parmigiano',
      'grana padano',
      'cheddar',
      'feta',
      'camembert',
      '|brie|',
      'gorgonzola',
      'mascarpone',
      'ricotta',
      'tilsiter',
      'raclette',
      'halloumi',
      'fromage',
      'formaggio',
    ],
  },
  { sprite: 'eggs', words: ['eier', '|ei|', '|egg|', '|eggs|', 'freilandei', 'bodenhaltung'] },
  // Bakery ---------------------------------------------------------------------------------
  {
    sprite: 'bread',
    words: [
      'brot',
      'bread',
      '|loaf',
      'toast',
      'baguette',
      'ciabatta',
      'striezel',
      'zopf',
      'wrap',
      'tortilla|',
    ],
  },
  {
    sprite: 'rolls',
    words: [
      'semmel',
      'weckerl',
      'brötchen',
      'gebäck',
      'kornspitz',
      'kipferl',
      'croissant',
      '|roll|',
      '|rolls|',
      '|buns|',
      '|bun|',
      'bagel',
      'brioche',
      'laugen',
      'brezel',
      'pretzel',
    ],
  },
  // Pantry ---------------------------------------------------------------------------------
  {
    sprite: 'pasta',
    words: [
      'nudel',
      'pasta',
      'spaghetti',
      'penne',
      'fusilli',
      'farfalle',
      'tagliatelle',
      'lasagne',
      'makkaroni',
      'macaroni',
      'maccheroni',
      'rigatoni',
      'linguine',
      'tortellini',
      'ravioli',
      'gnocchi',
      'noodle',
      'spätzle',
      'fleckerl',
      'barilla',
    ],
  },
  {
    sprite: 'rice',
    words: ['reis', '|rice', 'basmati', 'jasmin', 'risotto', 'couscous', 'bulgur', 'quinoa'],
  },
  {
    sprite: 'flour',
    words: [
      'mehl',
      'flour',
      'grieß',
      'semolina',
      'stärke',
      'backpulver',
      'baking powder',
      'germ|',
      'hefe',
      'yeast',
    ],
  },
  { sprite: 'sugar', words: ['zucker', 'sugar', 'süßstoff', 'sweetener'] },
  {
    sprite: 'salt',
    words: [
      'salz',
      '|salt|',
      'sea salt',
      'pfeffer',
      'black pepper',
      'peppercorn',
      'gewürz',
      'spice',
      'zimt',
      'cinnamon',
      'paprikapulver',
      'paprika edelsüß',
      'kümmel',
      'oregano',
      'curry|',
      'muskat',
    ],
  },
  {
    sprite: 'oil',
    words: [
      '|öl|',
      'olivenöl',
      'olivenol',
      'speiseöl',
      'speiseol',
      'rapsöl',
      'rapsol',
      'sonnenblumenöl',
      'sonnenblumenol',
      'kernöl',
      'kernol',
      'leinöl',
      'sesamöl',
      'kokosöl',
      '|oil|',
      'olive oil',
      'olio',
    ],
  },
  { sprite: 'vinegar', words: ['essig', 'vinegar', 'balsamic', 'balsamico', 'aceto'] },
  {
    sprite: 'ketchup',
    words: ['ketchup', 'sauce', 'soße', 'sosse', 'bbq', 'sriracha', 'tabasco', 'dressing'],
  },
  { sprite: 'mustard', words: ['senf', 'mustard', 'estragon', 'dijon'] },
  { sprite: 'mayo', words: ['mayo', 'mayonnaise', 'majonäse', 'aioli', 'remoulade', 'tartare'] },
  { sprite: 'pesto', words: ['pesto'] },
  {
    sprite: 'pasta-sauce',
    words: [
      'tomatensauce',
      'tomatensoße',
      'tomato sauce',
      'pasta sauce',
      'pastasauce',
      'sugo',
      'bolognese',
      'arrabbiata',
      'napoli',
      'marinara',
    ],
  },
  {
    sprite: 'jam',
    words: [
      'marmelade',
      'konfitüre',
      'fruchtaufstrich',
      '|jam|',
      'jam|',
      'jelly',
      'gelee',
      'powidl',
      'darbo',
    ],
  },
  { sprite: 'honey', words: ['honig', 'honey', 'ahornsirup', 'maple syrup', 'agave'] },
  {
    sprite: 'nut-spread',
    words: [
      'nutella',
      'nougat',
      'nuss nougat',
      'nougatcreme',
      'nusscreme',
      'haselnusscreme',
      'schokocreme',
      'erdnussbutter',
      'erdnusscreme',
      'peanut butter',
      'nut butter',
      'nussmus',
      'mandelmus',
      'aufstrich',
      'spread',
    ],
  },
  {
    sprite: 'coffee',
    words: [
      'kaffee',
      'coffee',
      'espresso',
      'cappuccino',
      'kaffeebohnen',
      'kaffee bohnen',
      'espressobohnen',
      'espresso bohnen',
      'crema bohnen',
      'ganze bohnen',
      'coffee beans',
      'kaffeepads',
      'kaffeekapseln',
      'nespresso',
      'tchibo',
      'jacobs',
      'meinl',
      'lavazza',
      'latte macchiato',
      'caffe latte',
    ],
  },
  {
    sprite: 'tea',
    words: [
      'tee|',
      '|tee',
      '|tea|',
      '|teas|',
      'teabag',
      'tea bag',
      'teebeutel',
      'kamille',
      'chamomile',
      'pfefferminz',
      'rooibos',
      'earl grey',
      'matcha',
      'teekanne',
    ],
  },
  {
    sprite: 'cereal',
    words: [
      'müsli',
      'muesli',
      'cornflakes',
      'cerealien',
      'cereal',
      'haferflocken',
      'hafer',
      '|oats',
      'oatmeal',
      'porridge',
      'granola',
      'flocken',
      'flakes',
      'smacks',
      'cheerios',
    ],
  },
  {
    sprite: 'crisps',
    words: [
      'chips',
      'crisps',
      'nachos',
      'popcorn',
      'flips',
      'pringles',
      'kelly',
      'salzstangerl',
      'brezeln',
      'pretzels',
      'cracker',
    ],
  },
  {
    sprite: 'chocolate',
    words: [
      'schokolade',
      'schoko',
      'chocolate',
      'kakao',
      'cocoa',
      'choco',
      'milka',
      'ritter sport',
      'lindt',
      'riegel',
      'praline',
      'mozartkugel',
      'bonbon',
      'süßigkeit',
      'sweets',
      'candy',
      'gummibär',
      'haribo',
    ],
  },
  {
    sprite: 'biscuits',
    words: [
      'keks',
      'biscuit',
      'cookie',
      'waffel',
      'wafer',
      'manner',
      'zwieback',
      'lebkuchen',
      'kuchen',
      'cake',
      'muffin',
      'brownie',
      'oreo',
    ],
  },
  {
    sprite: 'tinned-tomatoes',
    words: [
      'dosentomaten',
      'gehackte tomaten',
      'geschälte tomaten',
      'passierte tomaten',
      'tomaten gehackt',
      'tomaten passiert',
      'stückige tomaten',
      'tomatenstücke',
      'pelati',
      'passata',
      'tomatenmark',
      'tomato paste',
      'tomato puree',
      'tinned tomatoes',
      'canned tomatoes',
      'chopped tomatoes',
      'polpa',
    ],
  },
  {
    sprite: 'beans',
    words: [
      'bohnen',
      'beans',
      'kichererbsen',
      'chickpea',
      'erbsen',
      '|peas|',
      'linsen',
      'lentil',
      '|mais|',
      'sweetcorn',
      '|corn|',
      'kidney',
      'hummus',
    ],
  },
  {
    sprite: 'tuna',
    words: [
      'thunfisch',
      'tuna',
      'sardine',
      'sardellen',
      'anchovies',
      'makrele',
      'mackerel',
      'ölsardinen',
      'fischkonserve',
    ],
  },
  {
    sprite: 'soup',
    words: [
      'suppe',
      'soup',
      'brühe',
      'bouillon',
      'broth',
      'eintopf',
      'stew',
      'gulasch',
      'goulash',
      'chili con carne',
      'fertiggericht',
      'ready meal',
    ],
  },
  // Drinks ---------------------------------------------------------------------------------
  {
    sprite: 'water',
    words: [
      'wasser',
      'water',
      'mineral',
      'sprudel',
      'römerquelle',
      'vöslauer',
      'gasteiner',
      'evian',
      'volvic',
      'aqua',
    ],
  },
  {
    sprite: 'juice',
    words: [
      'saft',
      'juice',
      'nektar',
      'nectar',
      'smoothie',
      'eistee',
      'ice tea',
      'iced tea',
      'orangensaft',
      'orange juice',
      'multivitamin',
      'sirup',
      'syrup',
      '|rauch|',
      '|pago|',
    ],
  },
  {
    sprite: 'apple-juice',
    words: ['apfelsaft', 'apple juice', 'apfelsaftschorle', 'apfelschorle', 'cider', 'most|'],
  },
  {
    sprite: 'soda',
    label: 'red',
    words: [
      '|cola',
      'coca cola',
      'mezzo mix',
      '|coke|',
      'spezi',
      '|soda',
      'softdrink',
      'soft drink',
      'tonic',
    ],
  },
  {
    sprite: 'soda',
    label: 'orange',
    words: ['fanta', 'orangenlimo', 'orange soda', 'frucade', 'aperol'],
  },
  { sprite: 'soda', label: 'green', words: ['sprite', '7up', 'zitronenlimo', 'lemonade'] },
  {
    sprite: 'soda',
    label: 'yellow',
    words: [
      'almdudler',
      'club mate',
      'limo',
      'limonade',
      'kracherl',
      'energy',
      'energy drink',
      'red bull',
    ],
  },
  { sprite: 'soda', label: 'blue', words: ['pepsi'] },
  {
    sprite: 'beer',
    words: [
      'bier',
      '|beer',
      '|lager|',
      '|pils',
      'radler',
      'märzen',
      'zwickl',
      'hefeweizen',
      'weißbier',
      'weizenbier',
      'stout',
      '|ale|',
      '|ipa|',
      'ottakringer',
      'gösser',
      'stiegl',
      'zipfer',
      'puntigamer',
      'heineken',
      'budweiser',
    ],
  },
  {
    sprite: 'wine',
    words: [
      'wein',
      'wine',
      'sekt',
      'prosecco',
      'champagner',
      'champagne',
      'veltliner',
      'zweigelt',
      'riesling',
      'blaufränkisch',
      'merlot',
      'cabernet',
      'chardonnay',
      '|rosé|',
      'vino',
      'spritzer',
    ],
  },
  { sprite: 'drinks', words: ['getränk', 'drink', 'schorle'] },
  // Fruit and vegetables (weak: also flavours of other products) --------------------------
  { sprite: 'apple', weak: true, words: ['apfel', 'äpfel', 'apple', 'apfelmus'] },
  { sprite: 'banana', weak: true, words: ['banane', 'banana'] },
  {
    sprite: 'orange',
    weak: true,
    words: ['orange', 'mandarine', 'clementine', 'satsuma', 'grapefruit', 'blutorange'],
  },
  { sprite: 'lemon', weak: true, words: ['zitrone', 'lemon', 'limette', '|lime|', 'limes|'] },
  {
    sprite: 'tomato',
    weak: true,
    words: ['tomate', 'tomato', 'paradeiser', 'cherrytomate', 'rispentomate'],
  },
  {
    sprite: 'potato',
    weak: true,
    words: ['kartoffel', 'erdäpfel', 'erdapfel', 'potato', 'süßkartoffel'],
  },
  {
    sprite: 'onion',
    weak: true,
    words: ['zwiebel', 'onion', 'schalotte', 'shallot', 'lauch', 'porree', 'leek'],
  },
  {
    sprite: 'carrot',
    weak: true,
    words: ['karotte', 'möhre', 'carrot', 'pastinake', 'parsnip', 'rübe', 'radieschen', 'radish'],
  },
  { sprite: 'garlic', weak: true, words: ['knoblauch', 'garlic', 'ingwer', 'ginger'] },
  {
    sprite: 'cucumber',
    weak: true,
    words: ['gurke', 'cucumber', 'zucchini', 'courgette'],
  },
  {
    sprite: 'lettuce',
    weak: true,
    words: [
      'salat',
      'lettuce',
      'rucola',
      'rocket',
      'spinat',
      'spinach',
      'kohl',
      'kraut',
      'cabbage',
      'mangold',
      'vogerl',
      'endivie',
      'kale',
      'basilikum',
      'basil',
      'petersilie',
      'parsley',
      'schnittlauch',
      'kräuter',
      'herbs',
    ],
  },
  {
    sprite: 'pepper',
    weak: true,
    words: ['paprika', 'bell pepper', 'pepper', 'chili', 'jalapeño'],
  },
  { sprite: 'avocado', weak: true, words: ['avocado', 'guacamole'] },
  // Produce names that contain another product's word ("Wein-trauben", "P-reis-elbeeren").
  { sprite: 'grapes', words: ['weintraube', 'tafeltraube'] },
  { sprite: 'berries', words: ['preiselbeer'] },
  { sprite: 'produce', words: ['wassermelone', 'watermelon'] },
  { sprite: 'cucumber', words: ['essiggurke', 'gewürzgurke', 'salzgurke', 'cornichon', 'pickles'] },
  { sprite: 'pepper', words: ['pfefferoni', 'peperoni'] },
  {
    sprite: 'berries',
    weak: true,
    words: [
      'beere',
      'berry',
      'berries',
      'erdbeer',
      'himbeer',
      'heidelbeer',
      'blaubeer',
      'brombeer',
      'johannisbeer',
      'ribisel',
      'cranberr',
      'kirsche',
      'cherry',
      'cherries',
    ],
  },
  { sprite: 'grapes', weak: true, words: ['trauben', 'grape', 'weintrauben', 'rosinen', 'raisin'] },
  {
    sprite: 'produce',
    weak: true,
    words: [
      'gemüse',
      'vegetable',
      'veggie',
      'obst',
      'fruit',
      'früchte',
      'birne',
      'pear',
      'pfirsich',
      'peach',
      'marille',
      'aprikose',
      'apricot',
      'nektarine',
      'pflaume',
      'zwetschke',
      'plum',
      'melone',
      'melon',
      'kiwi',
      'mango',
      'ananas',
      'pineapple',
      'brokkoli',
      'broccoli',
      'karfiol',
      'blumenkohl',
      'cauliflower',
      'pilz',
      'champignon',
      'schwammerl',
      'mushroom',
      'aubergine',
      'melanzani',
      'eggplant',
      'fisolen',
      'green beans',
      'spargel',
      'asparagus',
      'kürbis',
      'pumpkin',
      'sellerie',
      'celery',
    ],
  },
  // Meat and fish --------------------------------------------------------------------------
  {
    sprite: 'meat',
    words: [
      'fleisch',
      'meat',
      'rind',
      'beef',
      'schwein',
      'pork',
      'faschiert',
      'hackfleisch',
      'mince',
      'steak',
      'schnitzel',
      'kotelett',
      'lamm',
      'lamb',
      'kalb',
      'veal',
      'braten',
      'roast',
      'burger',
      'patty',
      'hirsch',
      'wild|',
    ],
  },
  {
    sprite: 'chicken',
    words: [
      'huhn',
      'hühner',
      'hendl',
      'hähnchen',
      'chicken',
      'geflügel',
      'poultry',
      '|pute',
      'truthahn',
      'turkey',
      '|ente',
      '|duck',
      'nuggets',
      'chicken wings',
      'drumstick',
    ],
  },
  {
    sprite: 'fish',
    words: [
      'fisch',
      'fish',
      'lachs',
      'salmon',
      'forelle',
      'trout',
      'kabeljau',
      'dorsch',
      '|cod|',
      'seelachs',
      'pangasius',
      'zander',
      'karpfen',
      'garnele',
      'shrimp',
      'prawn',
      'scampi',
      'meeresfrüchte',
      'seafood',
    ],
  },
  {
    sprite: 'sausage',
    words: [
      'wurst',
      'würst',
      'sausage',
      'wiener',
      'frankfurter',
      'krainer',
      'debreziner',
      'bratwurst',
      'chorizo',
      'salami',
      'hot dog',
      'cabanossi',
      'kabanos',
    ],
  },
  {
    sprite: 'ham',
    words: [
      'schinken',
      '|ham|',
      'speck',
      'bacon',
      'prosciutto',
      'aufschnitt',
      'extrawurst',
      'leberkäse',
      'fleischkäse',
      'mortadella',
      'cold cuts',
      'pastrami',
    ],
  },
  // Frozen ---------------------------------------------------------------------------------
  { sprite: 'pizza', words: ['pizza', 'flammkuchen', 'calzone'] },
  {
    sprite: 'ice-cream',
    words: [
      'eis|',
      'eiscreme',
      'ice cream',
      'icecream',
      'gelato',
      'sorbet',
      'magnum',
      'cornetto',
      'frozen yogurt',
      'speiseeis',
    ],
  },
  {
    sprite: 'frozen-veg',
    weak: true,
    words: ['tiefkühl', 'tiefgekühlt', '|tk|', 'frozen', 'gefroren', 'iglo'],
  },
  {
    sprite: 'fries',
    words: ['pommes', 'fries', 'frites', 'kroketten', 'croquette', 'wedges', 'rösti', 'hash brown'],
  },
  { sprite: 'frozen', words: ['eiswürfel', 'ice cubes', 'tiefkühlkost'] },
  // Cleaning -------------------------------------------------------------------------------
  {
    sprite: 'dish-soap',
    words: [
      'spülmittel',
      'geschirrspülmittel',
      'washing up',
      'washing-up',
      'dish soap',
      'dishwashing',
      'pril',
      'fairy',
      'palmolive',
    ],
  },
  {
    sprite: 'detergent',
    words: [
      'waschmittel',
      'waschmittelkapseln',
      'vollwaschmittel',
      'colorwaschmittel',
      'feinwaschmittel',
      'weichspüler',
      'laundry',
      'detergent',
      'fabric softener',
      'persil',
      'ariel',
      'lenor',
      'bleiche',
      'bleach',
    ],
  },
  { sprite: 'sponge', words: ['schwamm', 'schwämme', 'sponge', 'scourer', 'spültuch', 'putztuch'] },
  {
    sprite: 'bin-bags',
    words: [
      'müllsack',
      'müllsäcke',
      'müllbeutel',
      'abfallsack',
      'abfallbeutel',
      'bin bag',
      'bin liner',
      'trash bag',
      'garbage bag',
      'rubbish bag',
    ],
  },
  {
    sprite: 'spray',
    words: [
      'reiniger',
      'cleaner',
      'spray',
      'putzmittel',
      'entkalker',
      'descaler',
      'desinfektion',
      'disinfect',
      'domestos',
      'cillit',
      'glasreiniger',
    ],
  },
  {
    sprite: 'cleaning',
    words: ['tabs|', 'spülmaschine', 'dishwasher', 'klarspüler', 'putz', 'cleaning'],
  },
  // Household ------------------------------------------------------------------------------
  {
    sprite: 'toilet-paper',
    words: [
      'toilettenpapier',
      'klopapier',
      'wc papier',
      'wc-papier',
      'toilet paper',
      'toilet roll',
      'loo roll',
      'toilet tissue',
    ],
  },
  {
    sprite: 'kitchen-roll',
    words: [
      'küchenrolle',
      'haushaltsrolle',
      'küchenpapier',
      'kitchen roll',
      'kitchen paper',
      'paper towel',
      'zewa',
    ],
  },
  {
    sprite: 'household',
    words: [
      'taschentücher',
      'tissues',
      'servietten',
      'napkins',
      'alufolie',
      'frischhaltefolie',
      'backpapier',
      'cling film',
      'kitchen foil',
      'batterie',
      'batteries',
      'glühbirne',
      'light bulb',
      'kerze',
      'candle',
      'zündhölzer',
      'matches',
    ],
  },
  // Personal care --------------------------------------------------------------------------
  {
    sprite: 'shampoo',
    words: [
      'shampoo',
      'duschgel',
      'dusch',
      'shower gel',
      'body wash',
      'spülung',
      'conditioner',
      'haarkur',
      'schaumbad',
      'bubble bath',
    ],
  },
  {
    sprite: 'toothpaste',
    words: [
      'zahnpasta',
      'zahncreme',
      'zahngel',
      'toothpaste',
      'zahnbürste',
      'toothbrush',
      'mundspülung',
      'mouthwash',
      'zahnseide',
      'floss',
      'colgate',
      'elmex',
      'sensodyne',
      'blend a med',
      'odol',
    ],
  },
  { sprite: 'soap', words: ['seife', 'soap', 'handwash', 'hand wash'] },
  {
    sprite: 'deodorant',
    words: [
      '|deo',
      'deospray',
      'deo spray',
      'deodorant',
      'antitranspirant',
      'antiperspirant',
      'rasierschaum',
      'haarspray',
    ],
  },
  {
    sprite: 'personal',
    words: [
      '|creme|',
      'handcreme',
      'gesichtscreme',
      'hautcreme',
      'körpercreme',
      'tagescreme',
      'nachtcreme',
      'fußcreme',
      'lotion',
      'bodylotion',
      'handcreme',
      'sonnencreme',
      'sunscreen',
      'nivea',
      'rasierer',
      'razor',
      'wattepads',
      'tampon',
      'binden',
      'windeln',
      'nappies',
      'diapers',
      'pflaster',
      'kosmetik',
    ],
  },
];

/** Frozen products: fresh vegetables become the frozen bag, potatoes become fries. */
const FROZEN_SWAP: Partial<Record<SpriteId, SpriteId>> = {
  produce: 'frozen-veg',
  carrot: 'frozen-veg',
  lettuce: 'frozen-veg',
  beans: 'frozen-veg',
  berries: 'frozen-veg',
  pepper: 'frozen-veg',
  onion: 'frozen-veg',
  potato: 'fries',
};

/** Folds text for matching: see rule 1 above. */
export function foldText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type Needle = {
  text: string;
  /** Characters of `text` that are keyword (without the boundary spaces). */
  length: number;
  /** Offset of the keyword's last character from the end of `text`. */
  tail: number;
  sprite: SpriteId;
  weak: boolean;
  label?: LabelName;
};

function needlesFor(rule: Rule, word: string): Needle[] {
  const start = word.startsWith('|');
  const end = word.endsWith('|');
  const core = word.replace(/^\||\|$/g, '');
  const spellings = new Set([foldText(core)]);
  // "Käse" also as "kase": people type without umlauts. Too short and it matches everything.
  const plain = foldText(core.replace(/[äöü]/g, (c) => ({ ä: 'a', ö: 'o', ü: 'u' })[c] ?? c));
  if (plain.length >= 4) spellings.add(plain);
  return [...spellings]
    .filter((s) => s.length > 0)
    .map((s) => ({
      text: `${start ? ' ' : ''}${s}${end ? ' ' : ''}`,
      length: s.length,
      tail: end ? 1 : 0,
      sprite: rule.sprite,
      weak: !!rule.weak,
      label: rule.label,
    }));
}

const NEEDLES: readonly Needle[] = RULES.flatMap((rule) =>
  rule.words.flatMap((word) => needlesFor(rule, word)),
);

export type SpriteMatch = { sprite: SpriteId; label?: LabelName; weak: boolean; keyword: string };

/** Words that start a description of what the product is in or with ("Thunfisch in Öl"). */
const PREPOSITIONS = /\s(?:in|im|mit|with|auf|aus|from|nach)\s/;

function bestNeedle(hay: string): Needle | null {
  let best: { needle: Needle; end: number } | null = null;
  for (const needle of NEEDLES) {
    const at = hay.lastIndexOf(needle.text);
    if (at < 0) continue;
    const end = at + needle.text.length - needle.tail;
    if (
      !best ||
      (best.needle.weak && !needle.weak) ||
      (best.needle.weak === needle.weak &&
        (end > best.end || (end === best.end && needle.length > best.needle.length)))
    ) {
      best = { needle, end };
    }
  }
  return best?.needle ?? null;
}

/** The best keyword hit in one piece of text, or null. */
export function matchText(text: string | null | undefined): SpriteMatch | null {
  if (!text) return null;
  const folded = foldText(text);
  if (!folded) return null;
  const hay = ` ${folded} `;
  // "Thunfisch in Öl", "Kekse mit Schokolade": a product word before the preposition wins.
  const cut = hay.slice(1).search(PREPOSITIONS);
  const head = cut > 0 ? bestNeedle(`${hay.slice(0, cut + 1)} `) : null;
  const best = head && !head.weak ? head : bestNeedle(hay);
  if (!best) return null;
  const { sprite, label, weak, text: keyword } = best;
  return { sprite, label, weak, keyword: keyword.trim() };
}

export type MatchSource = {
  name: string;
  full_name?: string | null;
  brand?: string | null;
  category?: string | null;
};

/**
 * The sprite for a product, or null when nothing matches (callers then use the category's
 * general picture). A product word in the name wins, then one in the pack name; flavour words
 * count only when neither has a product word; the brand is the last resort.
 */
export function matchProduct(source: MatchSource): SpriteMatch | null {
  const name = matchText(source.name);
  const full = matchText(source.full_name);
  const match =
    (name && !name.weak ? name : null) ??
    (full && !full.weak ? full : null) ??
    name ??
    full ??
    matchText(source.brand);
  if (!match) return null;
  if (source.category === 'frozen') {
    const swapped = FROZEN_SWAP[match.sprite];
    if (swapped) return { ...match, sprite: swapped, label: undefined };
  }
  return match;
}
