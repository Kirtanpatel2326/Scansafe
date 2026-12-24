/**
 * ScanSafe Guardian AI 2.3.7 — Canonical Multilingual Allergen Knowledge Base
 *
 * Single authoritative, versioned vocabulary shared across verifier, approval gate,
 * Smart Swap, Autonomous Agent, public search, and mobile contract parity.
 *
 * Supported languages (17):
 *   en (English), ar (Arabic), de (German), fr (French), es (Spanish),
 *   it (Italian), pt (Portuguese), nl (Dutch), fi (Finnish), sv (Swedish),
 *   da (Danish), no (Norwegian), pl (Polish), tr (Turkish), el (Greek),
 *   hi (Hindi), gu (Gujarati)
 *
 * References: EU Regulation (EU) No 1169/2011 Annex II, US FALCPA / FASTER Act,
 * GCC/GSO 9:2013 & UAE Food Law, FSSAI Food Safety Regulations.
 * Note: Automated dictionary screening never guarantees 100% medical safety.
 */

import type { Constraint } from './orchestrator/types'

export const ALLERGEN_KB_VERSION = '2.3.7'

export const SUPPORTED_ALLERGEN_LANGUAGES = [
  'en', 'ar', 'de', 'fr', 'es', 'it', 'pt', 'nl',
  'fi', 'sv', 'da', 'no', 'pl', 'tr', 'el', 'hi', 'gu',
] as const

export type SupportedLanguageCode = typeof SUPPORTED_ALLERGEN_LANGUAGES[number]

export const ALLERGEN_KB_SOURCES = [
  'EU Regulation (EU) No 1169/2011 Annex II',
  'US FDA FALCPA / FASTER Act',
  'GCC / GSO 9:2013 Prepackaged Food Labelling',
  'FSSAI Labelling & Display Regulations',
] as const

/**
 * Normalizes raw ingredient/allergen text for deterministic matching while
 * preserving the original source text unchanged alongside it.
 *
 * Handles:
 * - Unicode NFC normalization
 * - Open Food Facts emphasis underscores (`_Kaschunüsse_` -> `Kaschunüsse`)
 * - Markdown asterisks/formatting (`*Milk*` -> `Milk`)
 * - Smart quotes, zero-width chars, NBSP, OCR dash/line-break artifacts
 * - Safe punctuation spacing for boundary detection
 */
export function normalizeIngredientText(raw: string): string {
  if (!raw) return ''
  return raw
    .normalize('NFC')
    // Strip zero-width & BOM characters
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    // Replace non-breaking spaces and control whitespace
    .replace(/[\u00A0\r\n\t]+/g, ' ')
    // Unwrap Open Food Facts _underscore_ emphasis and *bold* markers cleanly
    .replace(/[_*`]+/g, ' ')
    // Normalize percentage & bracket punctuation to spaces while keeping letters/numbers
    .replace(/([()\[\]{}:;,/\\|•·""''„“”«»])/g, ' $1 ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Accent/diacritic-folded lowercase variant (keeps Latin/Arabic/Indic/Greek letters). */
export function foldDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
}

export const MULTILINGUAL_ALLERGEN_ALIASES: Record<Constraint, string[]> = {
  peanut: [
    // en
    'peanut', 'peanuts', 'groundnut', 'groundnuts', 'arachis', 'monkey nut', 'goober',
    // fr / es / it / pt / nl
    'arachide', 'arachides', 'cacahuete', 'cacahuetes', 'maní', 'mani', 'arachidi',
    'amendoim', 'amendoins', 'pinda', 'pinda\'s', 'pindas',
    // de
    'erdnuss', 'erdnüsse', 'erdnusse', 'erdnusskerne', 'erdnussbutter',
    // fi / sv / da / no
    'maapähkinä', 'maapähkinät', 'jordnöt', 'jordnötter', 'jordnød', 'jordnødder', 'peanøtt', 'peanøtter',
    // pl / tr / el
    'orzeszki ziemne', 'orzechy arachidowe', 'fıstık', 'yer fıstığı', 'αράπικο φιστίκι',
    // ar / hi / gu
    'فول سوداني', 'الفول السوداني', 'मूंगफली', 'મગફળી', 'સીંગદાણા',
  ],
  tree_nut: [
    // en (generic + specific tree nuts; peanut handled strictly separately!)
    'tree nut', 'tree nuts', 'tree-nut', 'tree-nuts', 'nuts', 'nut',
    'almond', 'almonds', 'cashew', 'cashews', 'cashew nut', 'cashew nuts',
    'walnut', 'walnuts', 'hazelnut', 'hazelnuts', 'filbert',
    'pistachio', 'pistachios', 'pecan', 'pecans',
    'macadamia', 'macadamias', 'brazil nut', 'brazil nuts',
    'pine nut', 'pine nuts', 'chestnut', 'chestnuts', 'praline', 'marzipan', 'nougat',
    // de (incl. Kaschunüsse / Cashewkerne / Pistazien / Mandeln / Haselnüsse / Walnüsse)
    'kaschunuss', 'kaschunüsse', 'kaschunusse', 'kaschu', 'kaschukerne',
    'cashewnuss', 'cashewnüsse', 'cashewnusse', 'cashewkerne',
    'mandel', 'mandeln', 'haselnuss', 'haselnüsse', 'haselnusse', 'haselnusskerne',
    'walnuss', 'walnüsse', 'walnusse', 'walnusskerne',
    'pistazie', 'pistazien', 'pekannuss', 'pekannüsse',
    'macadamianuss', 'macadamianüsse', 'paranuss', 'paranüsse',
    'schalenfrüchte', 'schalenfrüchten', 'schalenfruchte', 'schalenfruchten',
    'nüsse', 'nüssen', 'nusse', 'nussen', 'kaschunüssen', 'cashewnüssen',
    'haselnüssen', 'walnüssen', 'baumhasel',
    // fr
    'fruits à coque', 'fruit à coque', 'noix', 'noix de cajou', 'cajou',
    'amande', 'amandes', 'noisette', 'noisettes', 'pistache', 'pistaches',
    'noix de pécan', 'noix de macadamia', 'noix du brésil', 'pignons',
    // es / it / pt
    'frutos de cáscara', 'fruto de cáscara', 'frutos secos',
    'almendra', 'almendras', 'avellana', 'avellanas', 'nuez', 'nueces',
    'anacardo', 'anacardos', 'pistacho', 'pistachos', 'macadamia', 'pecana',
    'frutta a guscio', 'mandorla', 'mandorle', 'nocciola', 'nocciole',
    'noce', 'noci', 'anacardo', 'anacardi', 'pistacchio', 'pistacchi',
    'frutos de casca rija', 'amêndoa', 'amêndoas', 'avelã', 'avelãs',
    'noz', 'nozes', 'castanha de caju', 'caju', 'pistácio',
    // nl
    'noten', 'boomnoten', 'amandel', 'amandelen', 'hazelnoot', 'hazelnoten',
    'walnoot', 'walnoten', 'cashewnoot', 'cashewnoten', 'pistache', 'pistachenoot', 'pistachenoten',
    // fi / sv / da / no
    'pähkinä', 'pähkinät', 'cashewpähkinä', 'cashewpähkinät', 'manteli', 'mantelit',
    'hasselpähkinä', 'hasselpähkinät', 'saksanpähkinä', 'pistaasipähkinä',
    'nötter', 'trädnötter', 'mandel', 'hasselnöt', 'hasselnötter', 'valnöt', 'valnötter',
    'cashewnöt', 'cashewnötter', 'pistaschmandel', 'pistaschnöt',
    'nødder', 'trænødder', 'hasselnød', 'hasselnødder', 'valnød', 'valnødder', 'cashewnød', 'cashewnødder', 'pistacie',
    'nøtter', 'trenøtter', 'hasselnøtt', 'hasselnøtter', 'valnøtt', 'valnøtter', 'cashewnøtt', 'cashewnøtter', 'pistasjnøtt',
    // pl / tr / el
    'orzechy', 'migdały', 'orzechy laskowe', 'orzechy włoskie', 'orzechy nerkowca', 'nerkowiec', 'pistacje',
    'kabuklu yemiş', 'badem', 'fındık', 'ceviz', 'kaju', 'antep fıstığı',
    'καρποί με κέλυφος', 'αμύγδαλο', 'αμύγδαλα', 'φουντούκι', 'φουντούκια', 'καρύδι', 'καρύδια', 'κάσιους', 'φιστίκι',
    // ar / hi / gu
    'مكسرات', 'لوز', 'كاجو', 'جوز', 'بندق', 'فستق', 'عين الجمل', 'بيكان', 'ماكاديميا',
    'काजू', 'बादाम', 'अखरोट', 'पिस्ता', 'हेजलनट', 'मेवे',
    'કાજુ', 'બદામ', 'અખરોટ', 'પિસ્તા', 'સૂકો મેવો',
  ],
  milk: [
    // en
    'milk', 'milkfat', 'milk fat', 'casein', 'caseinate', 'sodium caseinate', 'calcium caseinate',
    'whey', 'whey powder', 'butter', 'butterfat', 'butter oil', 'ghee', 'paneer',
    'cheese', 'yogurt', 'yoghurt', 'curd', 'cream', 'lactose', 'lactalbumin', 'lactoglobulin',
    'buttermilk', 'skim milk', 'skimmed milk', 'whole milk', 'whole milk powder',
    'skimmed milk powder', 'milk solids', 'milk powder', 'milk protein', 'dairy', 'dairy fat',
    // de
    'milch', 'milchpulver', 'vollmilch', 'vollmilchpulver', 'magermilch', 'magermilchpulver',
    'molke', 'molkenpulver', 'süßmolkenpulver', 'sahne', 'butterreinfett', 'rahm',
    'kasein', 'caseinat', 'laktose', 'milcheiweiß', 'milchfett', 'buttermilch', 'käse', 'joghurt', 'quark',
    // fr
    'lait', 'lait écrémé', 'lait entier', 'lait en poudre', 'beurre', 'lactosérum',
    'crème', 'caséine', 'caséinate', 'fromage', 'yaourt', 'matière grasse laitière', 'lactose',
    // es / it / pt
    'leche', 'leche en polvo', 'leche desnatada', 'leche entera', 'mantequilla', 'suero de leche',
    'nata', 'queso', 'yogur', 'caseína', 'lactosa',
    'latte', 'latte in polvere', 'latte scremato', 'latte intero', 'burro', 'siero di latte',
    'panna', 'formaggio', 'caseina', 'lattosio',
    'leite', 'leite em pó', 'leite desnatado', 'manteiga', 'soro de leite', 'queijo', 'nata',
    // nl
    'melk', 'melkpoeder', 'magere melkpoeder', 'volle melk', 'wei', 'weipoeder',
    'boter', 'botervet', 'room', 'kaas', 'caseïne', 'lactose', 'karnemelk',
    // fi / sv / da / no
    'maito', 'maitojauhe', 'rasvaton maitojauhe', 'täysmaito', 'hera', 'herajauhe', 'voi', 'kerma', 'juusto', 'kaseiini', 'laktoosi',
    'mjölk', 'mjölkpulver', 'skummjölkspulver', 'helmjölk', 'vassle', 'vasslepulver', 'smör', 'grädde', 'ost',
    'mælk', 'mælkepulver', 'skummetmælkspulver', 'valle', 'vallepulver', 'smør', 'fløde', 'ost',
    'melk', 'melkepulver', 'skummetmelkpulver', 'myse', 'mysepulver', 'smør', 'fløte', 'ost',
    // pl / tr / el
    'mleko', 'mleko w proszku', 'odtłuszczone mleko', 'serwatka', 'masło', 'śmietana', 'ser', 'kazeina', 'laktoza',
    'süt', 'süt tozu', 'yağsız süt tozu', 'peynir altı suyu', 'tereyağı', 'krema', 'peynir', 'kazein', 'laktoz',
    'γάλα', 'σκόνη γάλακτος', 'αποβουτυρωμένο γάλα', 'ορός γάλακτος', 'βούτυρο', 'κρέμα', 'τυρί', 'καζεΐνη', 'λακτόζη',
    // ar / hi / gu
    'حليب', 'مسحوق الحليب', 'حليب مجفف', 'لبن', 'زبدة', 'لاكتوز', 'جبن', 'كريمة', 'مصل اللبن', 'كازين',
    'दूध', 'दूध पाउडर', 'मक्खन', 'घी', 'पनीर', 'मट्ठा', 'क्रीम', 'दही', 'लैक्टोज',
    'દૂધ', 'દૂધ પાવડર', 'માખણ', 'ઘી', 'પનીર', 'ક્રીમ', 'દહીં', 'લેક્ટોઝ',
  ],
  egg: [
    'egg', 'eggs', 'albumin', 'albumen', 'ovalbumin', 'mayonnaise', 'meringue', 'lysozyme',
    'egg white', 'egg yolk', 'whole egg', 'egg powder', 'dried egg',
    'oeuf', 'oeufs', 'œuf', 'œufs', 'blanc d\'œuf', 'jaune d\'œuf',
    'ei', 'eier', 'vollei', 'eigelb', 'eiweiß', 'eipulver', 'hühnerei',
    'huevo', 'huevos', 'clara de huevo', 'yema de huevo',
    'uovo', 'uova', 'albume', 'tuorlo',
    'ovo', 'ovos', 'clara de ovo',
    'eieren', 'eipoeder', 'eiwit', 'eigeel',
    'kananmuna', 'kananmunajauhe', 'muna',
    'ägg', 'äggpulver', 'äggvita', 'äggula',
    'æg', 'æggepulver', 'æggehvide', 'æggeblomme',
    'egg', 'eggepulver', 'eggehvite',
    'jajo', 'jaja', 'jajka', 'białko jaja',
    'yumurta', 'yumurta tozu', 'yumurta akı',
    'αυγό', 'αυγά', 'ασπράδι αυγού',
    'بيض', 'البيض', 'زلال البيض', 'صفار البيض', 'بياض البيض', 'مسحوق البيض',
    'अंडा', 'अंडे', 'ઈંડું', 'ઈંડા',
  ],
  soy: [
    // en
    'soy', 'soya', 'soybean', 'soybeans', 'soyabean', 'soyabeans', 'soy protein', 'soya protein',
    'soy flour', 'soya flour', 'soy milk', 'soya milk', 'tofu', 'tempeh', 'edamame', 'miso',
    'soy lecithin', 'soya lecithin', 'soyalecithin', 'soybean oil', 'textured vegetable protein', 'tvp',
    // de
    'soja', 'sojabohne', 'sojabohnen', 'sojalecithin', 'sojalecithine', 'sojalezithin',
    'sojamehl', 'sojaeiweiß', 'sojaprotein', 'sojamilch', 'sojaöl',
    // fr / es / it / pt / nl
    'lécithine de soja', 'lecithine de soja', 'protéine de soja', 'farine de soja', 'graines de soja',
    'lecitina de soja', 'soja', 'harina de soja', 'proteína de soja',
    'soia', 'lecitina di soia', 'farina di soia', 'proteine di soia',
    'lecitina de soja', 'farinha de soja',
    'soja', 'sojalecithine', 'soja-eiwit', 'sojabloem', 'sojabonen',
    // fi / sv / da / no
    'soija', 'soijalesitiini', 'soijapapu', 'soijaproteiini', 'soijajauho',
    'soja', 'sojalecitin', 'sojaböna', 'sojaprotein',
    'sojalecithin', 'sojabønne', 'sojaprotein',
    // pl / tr / el
    'lecytyna sojowa', 'sojowa', 'białko sojowe', 'soya lesitini', 'soya unu', 'σόγια', 'λεκιθίνη σόγιας',
    // ar / hi / gu
    'صويا', 'فول الصويا', 'ليسيثين الصويا', 'بروتين الصويا',
    'सोया', 'सोयाबीन', 'सोया लेसिथिन',
    'સોયા', 'સોયાબીન', 'સોયા લેસિથિન',
  ],
  wheat: [
    'wheat', 'maida', 'semolina', 'durum', 'atta', 'spelt', 'farina', 'couscous', 'bulgur', 'graham', 'emmer', 'einkorn',
    'blé', 'froment', 'weizen', 'weizenmehl', 'dinkel', 'trigo', 'frumento', 'grano', 'tarwe', 'vehnä', 'vete', 'hvede', 'hvete',
    'pszenica', 'buğday', 'σιτάρι', 'قمح', 'القمح', 'سميد', 'गेहूं', 'ઘઉં',
  ],
  gluten: [
    'gluten', 'wheat', 'barley', 'rye', 'malt', 'triticale', 'spelt', 'brewer\'s yeast',
    'blé', 'orge', 'seigle', 'weizen', 'gerste', 'roggen', 'malz', 'cebada', 'centeno', 'orzo', 'segale',
    'gerst', 'rogge', 'ohra', 'ruis', 'korn', 'råg', 'byg', 'rug', 'jęczmień', 'żyto', 'arpa', 'çavdar',
    'γλουτένη', 'κριθάρι', 'جلوتين', 'غلوتين', 'قمح', 'شعير', 'ग्लूटेन', 'जौ', 'ગ્લુટેન',
  ],
  sesame: [
    'sesame', 'sesames', 'sesame seed', 'sesame seeds', 'tahini', 'til seeds', 'gingelly', 'sesamum',
    'sésame', 'sesam', 'sésamo', 'sesamo', 'gergelim', 'sesamzaad', 'seesami', 'sezam', 'susam', 'σουσάμι',
    'سمسم', 'طحينة', 'तिल', 'તલ',
  ],
  crustacean: ['crustacean', 'crustaceans', 'shellfish', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish', 'krill', 'crustacés', 'krebstiere', 'crevette', 'gambas', 'قشريات', 'روبيان', 'جمبري'],
  fish: ['fish', 'fishes', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'tilapia', 'halibut', 'trout', 'surimi', 'poisson', 'fisch', 'pescado', 'pesce', 'peixe', 'vis', 'kala', 'fisk', 'ryba', 'balık', 'ψάρι', 'سمك', 'मछली', 'માછલી'],
  mustard: ['mustard', 'mustard seed', 'mustard powder', 'mustard oil', 'dijon', 'moutarde', 'senf', 'mostaza', 'senape', 'mostarda', 'mosterd', 'sinappi', 'senap', 'gorczyca', 'hardal', 'μουστάρδα', 'خردل', 'सरसों', 'રાઈ'],
  celery: ['celery', 'celeriac', 'celery seed', 'celery salt', 'céleri', 'sellerie', 'apio', 'sedano', 'aipo', 'selderij', 'selleri', 'seler', 'kereviz', 'σέλινο', 'كرفس'],
  lupin: ['lupin', 'lupine', 'lupin flour', 'lupin bean', 'lupine', 'altramuz', 'lupino', 'tremoço', 'lupiini', 'łubin', 'ترمز'],
  mollusc: ['mollusc', 'molluscs', 'mollusk', 'mollusks', 'clam', 'mussel', 'oyster', 'squid', 'octopus', 'scallop', 'snail', 'calamari', 'mollusques', 'weichtiere', 'رخويات'],
  sulphite: [
    'sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulfur dioxide', 'sulphur dioxide',
    'sodium bisulphite', 'sodium bisulfite', 'potassium metabisulphite', 'potassium metabisulfite',
    'sodium metabisulphite', 'sodium metabisulfite',
    'e220', 'e221', 'e222', 'e223', 'e224', 'e225', 'e226', 'e227', 'e228',
    'sulfites', 'sulfite', 'schwefeldioxid', 'كبريتيت',
  ],
  jain: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'potato', 'potatoes', 'potato starch', 'potato flour', 'potato solids', 'potato flakes', 'dehydrated potato',
    'carrot', 'carrots', 'radish', 'mooli', 'ginger', 'ginger powder', 'ginger extract',
    'beetroot', 'beet', 'turnip', 'sweet potato', 'tapioca', 'cassava', 'yam', 'yams', 'arrowroot', 'colocasia', 'taro', 'arbi', 'lotus stem',
    'honey', 'mushroom', 'mushrooms', 'yeast', 'yeast extract', 'vinegar', 'figs',
  ],
  swaminarayan: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'hing', 'asafoetida', 'asafetida', 'masoor', 'red lentil',
  ],
  halal: [
    'pork', 'bacon', 'ham', 'lard', 'porcine', 'swine', 'boar',
    'gelatin', 'gelatine', 'pork gelatin', 'animal shortening', 'tallow', 'suet',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'beer', 'rum', 'whisky', 'whiskey',
    'brandy', 'vodka', 'gin', 'tequila', 'champagne', 'mirin', 'sake', 'cooking wine',
    'carmine', 'cochineal', 'e120', 'e441', 'e542', 'e904', 'shellac', 'e920', 'l-cysteine',
    'animal rennet', 'pepsin', 'isinglass', 'blood plasma',
  ],
}

export const MULTILINGUAL_PRECAUTIONARY_REGEX =
  /(?:may\s+contain|traces?\s+of|peut\s+contenir|traces?\s+[eé]ventuelles?|kann\s+spuren\s+(?:von\s+)?enthalten|spuren\s+von|puede\s+contener|trazas?\s+de|pu[oò]\s+contenere|tracce\s+di|pode\s+conter|vest[ií]gios\s+de|kan\s+sporen\s+bevatten|saattaa\s+sis[aä]lt[aä][aä]|kan\s+inneh[aå]lla\s+sp[aå]r|kan\s+indeholde\s+spor|kan\s+inneholde\s+spor|mo[zż]e\s+zawiera[cć]|izler\s+i[cç]erebilir|ενδέχεται\s+να\s+περιέχει|قد\s+يحتوي|آثار\s+من|shared\s+(?:equipment|facility|line)|(?:manufactured|processed|made|produced|packaged|handled)\s+(?:on|in)|cross.contact)/i

/**
 * Checks whether an ingredient text uses a script we cannot reliably screen
 * with our 17-language dictionary (e.g., CJK, Korean, Thai, Hebrew, Cyrillic).
 * Fail-closed: returns `unsupported: true` so the verifier returns NEEDS_REVIEW.
 */
export function detectUnsupportedIngredientLanguage(rawText: string): {
  unsupported: boolean
  detectedScript: string | null
} {
  const s = (rawText || '').trim()
  if (!s) return { unsupported: false, detectedScript: null }
  if (/[\u4E00-\u9FFF\u3040-\u30FF]/.test(s)) return { unsupported: true, detectedScript: 'CJK / Japanese' }
  if (/[\uAC00-\uD7AF]/.test(s)) return { unsupported: true, detectedScript: 'Korean Hangul' }
  if (/[\u0E00-\u0E7F]/.test(s)) return { unsupported: true, detectedScript: 'Thai' }
  if (/[\u0590-\u05FF]/.test(s)) return { unsupported: true, detectedScript: 'Hebrew' }
  if (/[\u0400-\u04FF]/.test(s)) return { unsupported: true, detectedScript: 'Cyrillic' }
  return { unsupported: false, detectedScript: null }
}

export const PLACEHOLDER_ALLERGEN_DECLARATIONS = new Set([
  'no explicit allergen tags in public record.',
  'no explicit allergen declaration recorded.',
  'ingredients not recorded in internal cache entry.',
  'ingredient list unpopulated in public database record.',
  'none',
  'n/a',
  'unknown',
])

export function isPlaceholderAllergenStatement(statement: string): boolean {
  const norm = (statement || '').trim().toLowerCase()
  if (!norm) return true
  return PLACEHOLDER_ALLERGEN_DECLARATIONS.has(norm)
}
