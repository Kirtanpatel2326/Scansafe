/**
 * ScanSafe Guardian AI 2.3.8 — Canonical Precompiled Multilingual Allergen Knowledge Base
 *
 * Single authoritative, versioned vocabulary and precompiled matching pipeline shared
 * across deterministic verifier, canonical eligibility engine, approval gate, Smart Swap,
 * Autonomous Agent, public search, and mobile contracts.
 *
 * Key 2.3.8 upgrades:
 * - Precompiled regex/boundary structures built ONCE at module initialization (zero regex compilation inside product loops).
 * - Full Arabic normalization (NFKC presentation forms, harakat/diacritics, tatweel removal,
 *   letter folding) + validated Arabic definite article / proclitic matching (`ال`, `و`, `ف`, `ب`, `ل`, `ك`)
 *   so `الحليب`, `والحليب`, `الكاجو`, `والكاجو`, `اللوز`, `الفستق`, `الصويا` are reliably caught.
 * - Validated Arabic contextual handling (`حليب جوز الهند`, `حليب اللوز`, `حليب الصويا`, `زبدة الكاكاو`).
 * - Validated German & European compound ingredients (`Mandelmus`, `Cashewmus`, `Haselnussmus`,
 *   `Erdnussmus`, `Pistazienmus`, `Mandelmehl`, `Haselnusscreme`, `Sojaproteinisolat`, `Milchzucker`,
 *   `Milcheiweiß`, `Molkenprotein`, `Molkenproteinkonzentrat`, `Süßmolkenpulver`, `Magermilchpulver`).
 * - Documented separation between strict milk-allergy policy (excludes milk proteins AND milk sugar/lactose)
 *   and lactose-intolerance guidance.
 * - Complete placeholder, truncated, and blank ingredient/allergen evidence checks.
 *
 * Supported languages (17):
 *   en, ar, de, fr, es, it, pt, nl, fi, sv, da, no, pl, tr, el, hi, gu
 *
 * References: EU Regulation (EU) No 1169/2011 Annex II, US FALCPA / FASTER Act,
 * GCC/GSO 9:2013 & UAE Food Law, FSSAI Food Safety Regulations.
 * Note: Automated dictionary screening never guarantees 100% medical safety.
 */

import type { Constraint } from './orchestrator/types'

export const ALLERGEN_KB_VERSION = '2.3.8'

export const MAX_INGREDIENT_SCREEN_CHARS = 12000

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
 * Policy documentation:
 * Strict `milk` allergy covers mammalian milk proteins (casein, whey, lactalbumin,
 * Milcheiweiß, Molkenprotein, بروتين الحليب), milk fat/solids, AND milk-derived sugars
 * (`lactose`, `Milchzucker`, `لاكتوز`) per EU Annex II / FALCPA unless a product carries
 * an independently verified clinical exemption (pharmaceutical-grade lactase-free/protein-free
 * lactose is not assumed safe from generic retail ingredient lists).
 * Lactose intolerance is evaluated separately via the `lactose-free` dietary preference profile.
 */
export const MILK_POLICY_DOCUMENTATION = {
  milkAllergyPolicy: 'STRICT_MILK_PROTEIN_AND_DERIVATIVES',
  includesMilchzuckerUnderMilkAllergy: true,
  separateLactoseIntolerancePolicyId: 'lactose-free',
} as const

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/
const NON_ASCII_RE = /[^\x00-\x7F]/

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Normalizes raw ingredient/allergen text for deterministic matching while
 * preserving the original source text unchanged alongside it.
 *
 * Handles:
 * - Unicode NFKC (normalizes Arabic presentation forms) + NFC
 * - Zero-width chars, BOM, NBSP, tatweel (`ـ`), Arabic comma/semicolon (`،`, `؛`)
 * - Arabic-Indic digits (`٠-٩`) -> ASCII digits (`0-9`)
 * - Open Food Facts emphasis underscores (`_Kaschunüsse_`) & markdown asterisks (`*Milk*`)
 * - Safe punctuation spacing for clean token boundaries
 */
export function normalizeIngredientText(raw: string): string {
  if (!raw) return ''
  return raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u0640]/g, '')
    .replace(/[\u00A0\r\n\t]+/g, ' ')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/،/g, ', ')
    .replace(/؛/g, '; ')
    .replace(/[_*`]+/g, ' ')
    .replace(/([()\[\]{}:;,/\\|•·""''„“”«»٪%])/g, ' $1 ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Accent/diacritic-folded lowercase normalization for Latin & Arabic matching.
 * Strips Arabic harakat/tashkeel (`\u064B-\u065F\u0670\u06D6-\u06ED`), folds
 * Latin diacritics, German `ß -> ss`, ligatures `œ -> oe`, `æ -> ae`, and
 * standardizes Arabic Alef/Teh-Marbuta/Alef-Maksura/Hamza carriers.
 */
export function foldDiacritics(input: string): string {
  return input
    .normalize('NFKC')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
}

export const MULTILINGUAL_ALLERGEN_ALIASES: Record<Constraint, string[]> = {
  peanut: [
    // en
    'peanut', 'peanuts', 'groundnut', 'groundnuts', 'arachis', 'monkey nut', 'goober',
    // fr / es / it / pt / nl
    'arachide', 'arachides', 'cacahuete', 'cacahuetes', 'maní', 'mani', 'arachidi',
    'amendoim', 'amendoins', 'pinda', "pinda's", 'pindas',
    // de
    'erdnuss', 'erdnüsse', 'erdnusse', 'erdnusskerne', 'erdnussbutter',
    'erdnussmus', 'erdnussmehl', 'erdnussöl', 'erdnussprotein', 'erdnussstücke',
    // fi / sv / da / no
    'maapähkinä', 'maapähkinät', 'jordnöt', 'jordnötter', 'jordnød', 'jordnødder', 'peanøtt', 'peanøtter',
    // pl / tr / el
    'orzeszki ziemne', 'orzechy arachidowe', 'fıstık', 'yer fıstığı', 'αράπικο φιστίκι',
    // ar / hi / gu
    'فول سوداني', 'الفول السوداني', 'فول سودانى', 'زبدة الفول السوداني', 'كاكاوية',
    'मूंगफली', 'મગફળી', 'સીંગદાણા',
  ],
  tree_nut: [
    // en (generic + specific tree nuts; peanut handled strictly separately)
    'tree nut', 'tree nuts', 'tree-nut', 'tree-nuts', 'nuts', 'nut',
    'almond', 'almonds', 'cashew', 'cashews', 'cashew nut', 'cashew nuts',
    'walnut', 'walnuts', 'hazelnut', 'hazelnuts', 'filbert',
    'pistachio', 'pistachios', 'pecan', 'pecans',
    'macadamia', 'macadamias', 'brazil nut', 'brazil nuts',
    'pine nut', 'pine nuts', 'chestnut', 'chestnuts', 'praline', 'marzipan', 'nougat',
    // de (compounds & inflections)
    'kaschunuss', 'kaschunüsse', 'kaschunusse', 'kaschu', 'kaschukerne', 'kaschunüssen', 'kaschumark',
    'cashewnuss', 'cashewnüsse', 'cashewnusse', 'cashewkerne', 'cashewnüssen', 'cashewmus', 'cashewmehl', 'cashewcreme', 'cashewbutter',
    'mandel', 'mandeln', 'mandelmus', 'mandelmehl', 'mandelcreme', 'mandelpaste', 'mandelbutter', 'mandelmilch', 'mandelstückchen', 'marzipanrohmasse',
    'haselnuss', 'haselnüsse', 'haselnusse', 'haselnusskerne', 'haselnüssen', 'haselnussmus', 'haselnusscreme', 'haselnussmehl', 'haselnussmark', 'nougatcreme', 'nusscreme',
    'walnuss', 'walnüsse', 'walnusse', 'walnusskerne', 'walnüssen', 'walnussmus',
    'pistazie', 'pistazien', 'pistazienmus', 'pistaziencreme', 'pistazienkerne',
    'pekannuss', 'pekannüsse', 'macadamianuss', 'macadamianüsse', 'paranuss', 'paranüsse',
    'schalenfrüchte', 'schalenfrüchten', 'schalenfruchte', 'schalenfruchten',
    'nüsse', 'nüssen', 'nusse', 'nussen', 'baumhasel',
    // fr
    'fruits à coque', 'fruit à coque', 'noix', 'noix de cajou', 'cajou', 'purée de cajou',
    'amande', 'amandes', 'purée d\'amande', 'poudre d\'amande',
    'noisette', 'noisettes', 'purée de noisette', 'pistache', 'pistaches',
    'noix de pécan', 'noix de macadamia', 'noix du brésil', 'pignons',
    // es / it / pt
    'frutos de cáscara', 'fruto de cáscara', 'frutos secos',
    'almendra', 'almendras', 'crema de almendra', 'avellana', 'avellanas', 'nuez', 'nueces',
    'anacardo', 'anacardos', 'crema de anacardo', 'pistacho', 'pistachos', 'macadamia', 'pecana',
    'frutta a guscio', 'mandorla', 'mandorle', 'crema di mandorle', 'nocciola', 'nocciole',
    'noce', 'noci', 'anacardo', 'anacardi', 'pistacchio', 'pistacchi',
    'frutos de casca rija', 'amêndoa', 'amêndoas', 'avelã', 'avelãs',
    'noz', 'nozes', 'castanha de caju', 'caju', 'pistácio',
    // nl
    'noten', 'boomnoten', 'amandel', 'amandelen', 'amandelpasta', 'hazelnoot', 'hazelnoten', 'hazelnootpasta',
    'walnoot', 'walnoten', 'cashewnoot', 'cashewnoten', 'cashewpasta', 'pistache', 'pistachenoot', 'pistachenoten',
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
    // ar (prefix handling also matches ال / والـ) + hi + gu
    'مكسرات', 'لوز', 'كاجو', 'جوز', 'بندق', 'فستق', 'فستق حلبي', 'عين الجمل', 'بيكان', 'ماكاديميا', 'جوز البرازيل',
    'काजू', 'बादाम', 'अखरोट', 'पिस्ता', 'हेजलनट', 'मेवे',
    'કાજુ', 'બદામ', 'અખરોટ', 'પિસ્તા', 'સૂકો મેવો',
  ],
  milk: [
    // en
    'milk', 'milkfat', 'milk fat', 'casein', 'caseinate', 'sodium caseinate', 'calcium caseinate',
    'whey', 'whey powder', 'whey protein', 'whey protein concentrate', 'whey protein isolate',
    'butter', 'butterfat', 'butter oil', 'ghee', 'paneer',
    'cheese', 'yogurt', 'yoghurt', 'curd', 'cream', 'lactose', 'lactalbumin', 'lactoglobulin',
    'buttermilk', 'skim milk', 'skimmed milk', 'whole milk', 'whole milk powder',
    'skimmed milk powder', 'milk solids', 'milk powder', 'milk protein', 'dairy', 'dairy fat',
    // de (strict milk-allergy policy includes dairy proteins AND Milchzucker/lactose)
    'milch', 'milchpulver', 'vollmilch', 'vollmilchpulver', 'magermilch', 'magermilchpulver',
    'molke', 'molkenpulver', 'süßmolkenpulver', 'suessmolkenpulver', 'susmolkenpulver',
    'molkenprotein', 'molkenproteinkonzentrat', 'molkenerzeugnis', 'butterreinfett',
    'sahne', 'rahm', 'kasein', 'caseinat', 'laktose', 'milchzucker', 'milcheiweiß', 'milcheiweiss',
    'milchfett', 'buttermilch', 'buttermilchpulver', 'käse', 'joghurt', 'quark', 'butter',
    // fr
    'lait', 'lait écrémé', 'lait entier', 'lait en poudre', 'beurre', 'lactosérum',
    'crème', 'caséine', 'caséinate', 'fromage', 'yaourt', 'matière grasse laitière', 'lactose', 'sucre de lait',
    // es / it / pt
    'leche', 'leche en polvo', 'leche desnatada', 'leche entera', 'mantequilla', 'suero de leche',
    'nata', 'queso', 'yogur', 'caseína', 'lactosa',
    'latte', 'latte in polvere', 'latte scremato', 'latte intero', 'burro', 'siero di latte',
    'panna', 'formaggio', 'caseina', 'lattosio',
    'leite', 'leite em pó', 'leite desnatado', 'manteiga', 'soro de leite', 'queijo', 'nata', 'lactose',
    // nl
    'melk', 'melkpoeder', 'magere melkpoeder', 'volle melk', 'wei', 'weipoeder', 'weiproteïne',
    'boter', 'botervet', 'room', 'kaas', 'caseïne', 'lactose', 'melksuiker', 'karnemelk',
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
    'حليب', 'مسحوق الحليب', 'حليب مجفف', 'حليب منزوع الدسم', 'حليب كامل الدسم',
    'بروتين الحليب', 'مشتقات الحليب', 'مصل اللبن', 'لبن', 'زبدة', 'سمن', 'لاكتوز', 'سكر الحليب', 'جبن', 'جبنة', 'كريمة', 'قشطة', 'كازين',
    'दूध', 'दूध पाउडर', 'मक्खन', 'घी', 'पनीर', 'मट्ठा', 'क्रीम', 'दही', 'लैक्टोज',
    'દૂધ', 'દૂધ પાવડર', 'માખણ', 'ઘી', 'પનીર', 'ક્રીમ', 'દહીં', 'લેક્ટોઝ',
  ],
  egg: [
    'egg', 'eggs', 'albumin', 'albumen', 'ovalbumin', 'mayonnaise', 'meringue', 'lysozyme',
    'egg white', 'egg yolk', 'whole egg', 'egg powder', 'dried egg',
    'oeuf', 'oeufs', 'œuf', 'œufs', 'blanc d\'œuf', 'jaune d\'œuf',
    'ei', 'eier', 'vollei', 'eigelb', 'eiweiß', 'eiweiss', 'eipulver', 'hühnerei', 'hühnereiweiß',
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
    'soy', 'soya', 'soybean', 'soybeans', 'soyabean', 'soyabeans', 'soy protein', 'soy protein isolate', 'soya protein',
    'soy flour', 'soya flour', 'soy milk', 'soya milk', 'tofu', 'tempeh', 'edamame', 'miso',
    'soy lecithin', 'soya lecithin', 'soyalecithin', 'soybean oil', 'textured vegetable protein', 'tvp',
    // de (compounds)
    'soja', 'sojabohne', 'sojabohnen', 'sojalecithin', 'sojalecithine', 'sojalezithin',
    'sojamehl', 'sojaeiweiß', 'sojaeiweiss', 'sojaprotein', 'sojaproteinisolat', 'sojaproteinkonzentrat',
    'sojamilch', 'sojaöl', 'sojaextrakt', 'sojasauce', 'sojasoße',
    // fr / es / it / pt / nl
    'lécithine de soja', 'lecithine de soja', 'protéine de soja', 'isolat de protéine de soja', 'farine de soja', 'graines de soja',
    'lecitina de soja', 'soja', 'harina de soja', 'proteína de soja', 'aislado de proteína de soja',
    'soia', 'lecitina di soia', 'farina di soia', 'proteine di soia',
    'lecitina de soja', 'farinha de soja',
    'soja', 'sojalecithine', 'soja-eiwit', 'sojaproteïne', 'sojabloem', 'sojabonen',
    // fi / sv / da / no
    'soija', 'soijalesitiini', 'soijapapu', 'soijaproteiini', 'soijajauho',
    'soja', 'sojalecitin', 'sojaböna', 'sojaprotein',
    'sojalecithin', 'sojabønne', 'sojaprotein',
    // pl / tr / el
    'lecytyna sojowa', 'sojowa', 'białko sojowe', 'soya lesitini', 'soya proteini', 'soya unu', 'σόγια', 'λεκιθίνη σόγιας',
    // ar / hi / gu
    'صويا', 'فول الصويا', 'ليسيثين الصويا', 'بروتين الصويا', 'زيت الصويا', 'دقيق الصويا',
    'सोया', 'सोयाबीन', 'सोया लेसिथिन',
    'સોયા', 'સોયાબીન', 'સોયા લેસિથિન',
  ],
  wheat: [
    'wheat', 'wheat flour', 'whole wheat', 'maida', 'semolina', 'durum', 'atta', 'spelt', 'farina', 'couscous', 'bulgur', 'graham', 'emmer', 'einkorn',
    'blé', 'farine de blé', 'froment', 'weizen', 'weizenmehl', 'weizenstärke', 'weizeneiweiß', 'dinkel', 'trigo', 'frumento', 'grano', 'tarwe', 'tarwemeel',
    'vehnä', 'vehnäjauho', 'vete', 'vetemjöl', 'hvede', 'hvedemel', 'hvete', 'hvetemel',
    'pszenica', 'mąka pszenna', 'buğday', 'buğday unu', 'σιτάρι',
    'قمح', 'دقيق القمح', 'سميد', 'برغل',
    'गेहूं', 'મેંદો', 'ઘઉં',
  ],
  gluten: [
    'gluten', 'wheat', 'barley', 'rye', 'malt', 'triticale', 'spelt', 'brewer\'s yeast',
    'blé', 'orge', 'seigle', 'weizen', 'weizenmehl', 'gerste', 'gerstenmalz', 'roggen', 'malz',
    'cebada', 'centeno', 'orzo', 'segale',
    'gerst', 'rogge', 'ohra', 'ruis', 'korn', 'råg', 'byg', 'rug', 'jęczmień', 'żyto', 'arpa', 'çavdar',
    'γλουτένη', 'κριθάρι',
    'جلوتين', 'غلوتين', 'قمح', 'شعير', 'جاودار', 'شوفان غير خال من الجلوتين',
    'ग्लूटेन', 'जौ', 'ગ્લુટેન',
  ],
  sesame: [
    'sesame', 'sesames', 'sesame seed', 'sesame seeds', 'tahini', 'til seeds', 'gingelly', 'sesamum',
    'sésame', 'graines de sésame', 'sesam', 'sesamsamen', 'sesammus', 'sesamöl',
    'sésamo', 'ajonjolí', 'sesamo', 'gergelim', 'sesamzaad', 'seesami', 'sezam', 'susam', 'σουσάμι',
    'سمسم', 'بذور السمسم', 'طحينة', 'راشي',
    'तिल', 'તલ',
  ],
  crustacean: ['crustacean', 'crustaceans', 'shellfish', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish', 'krill', 'crustacés', 'krebstiere', 'crevette', 'gambas', 'قشريات', 'روبيان', 'جمبري', 'كابوريا'],
  fish: ['fish', 'fishes', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'tilapia', 'halibut', 'trout', 'surimi', 'poisson', 'fisch', 'pescado', 'pesce', 'peixe', 'vis', 'kala', 'fisk', 'ryba', 'balık', 'ψάρι', 'سمك', 'أسماك', 'تونة', 'سلمون', 'मछली', 'માછલી'],
  mustard: ['mustard', 'mustard seed', 'mustard powder', 'mustard oil', 'dijon', 'moutarde', 'senf', 'senfsaat', 'senfkörner', 'mostaza', 'senape', 'mostarda', 'mosterd', 'sinappi', 'senap', 'gorczyca', 'hardal', 'μουστάρδα', 'خردل', 'सरसों', 'રાઈ'],
  celery: ['celery', 'celeriac', 'celery seed', 'celery salt', 'céleri', 'sellerie', 'knollensellerie', 'apio', 'sedano', 'aipo', 'selderij', 'selleri', 'seler', 'kereviz', 'σέλινο', 'كرفس'],
  lupin: ['lupin', 'lupine', 'lupin flour', 'lupin bean', 'altramuz', 'lupino', 'tremoço', 'lupiini', 'łubin', 'ترمز', 'ترمس'],
  mollusc: ['mollusc', 'molluscs', 'mollusk', 'mollusks', 'clam', 'mussel', 'oyster', 'squid', 'octopus', 'scallop', 'snail', 'calamari', 'mollusques', 'weichtiere', 'رخويات', 'حبار', 'محار'],
  sulphite: [
    'sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulfur dioxide', 'sulphur dioxide',
    'sodium bisulphite', 'sodium bisulfite', 'potassium metabisulphite', 'potassium metabisulfite',
    'sodium metabisulphite', 'sodium metabisulfite',
    'e220', 'e221', 'e222', 'e223', 'e224', 'e225', 'e226', 'e227', 'e228',
    'sulfites', 'sulfite', 'schwefeldioxid', 'sulfite', 'كبريتيت', 'ثاني أكسيد الكبريت',
  ],
  jain: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'gelatine', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'potato', 'potatoes', 'potato starch', 'potato flour', 'potato solids', 'potato flakes', 'dehydrated potato',
    'carrot', 'carrots', 'radish', 'mooli', 'ginger', 'ginger powder', 'ginger extract',
    'beetroot', 'beet', 'turnip', 'sweet potato', 'tapioca', 'cassava', 'yam', 'yams', 'arrowroot', 'colocasia', 'taro', 'arbi', 'lotus stem',
    'honey', 'mushroom', 'mushrooms', 'yeast', 'yeast extract', 'vinegar', 'figs',
    'بصل', 'ثوم', 'بطاطس', 'بطاطا', 'عسل', 'جيلاتين', 'كحول', 'لحم', 'دجاج', 'بيض',
  ],
  swaminarayan: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'gelatine', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'hing', 'asafoetida', 'asafetida', 'masoor', 'red lentil',
    'بصل', 'ثوم', 'جيلاتين', 'كحول', 'لحم', 'دجاج', 'بيض',
  ],
  halal: [
    'pork', 'bacon', 'ham', 'lard', 'porcine', 'swine', 'boar',
    'gelatin', 'gelatine', 'pork gelatin', 'animal shortening', 'tallow', 'suet',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'beer', 'rum', 'whisky', 'whiskey',
    'brandy', 'vodka', 'gin', 'tequila', 'champagne', 'mirin', 'sake', 'cooking wine',
    'carmine', 'cochineal', 'e120', 'e441', 'e542', 'e904', 'shellac', 'e920', 'l-cysteine',
    'animal rennet', 'pepsin', 'isinglass', 'blood plasma',
    'خنزير', 'لحم خنزير', 'شحم خنزير', 'كحول', 'نبيذ', 'إيثانول',
  ],
}

/**
 * Validated precautionary cross-contact regex across 17 languages.
 * Note: Arabic strictly matches `قد يحتوي` ("may contain") or `آثار من` ("traces of")
 * or `منشأة تتعامل مع` ("facility handling"), NEVER bare `يحتوي على` ("contains")!
 */
export const MULTILINGUAL_PRECAUTIONARY_REGEX =
  /(?:may\s+contain|traces?\s+of|peut\s+contenir|traces?\s+[eé]ventuelles?|kann\s+spuren\s+(?:von\s+)?enthalten|spuren\s+von|kann\s+.*?\s+enthalten\s+sein|puede\s+contener|trazas?\s+de|pu[oò]\s+contenere|tracce\s+di|pode\s+conter|vest[ií]gios\s+de|kan\s+sporen\s+bevatten|saattaa\s+sis[aä]lt[aä][aä]|kan\s+inneh[aå]lla\s+sp[aå]r|kan\s+indeholde\s+spor|kan\s+inneholde\s+spor|mo[zż]e\s+zawiera[cć]|izler\s+i[cç]erebilir|ενδέχεται\s+να\s+περιέχει|قد\s+يحتوي(?:\s+على)?|آثار\s+من|تم\s+تصنيعه\s+في\s+منشأ[ةه]\s+تتعامل\s+مع|في\s+منشأ[ةه]\s+تتعامل\s+مع|shared\s+(?:equipment|facility|line)|(?:manufactured|processed|made|produced|packaged|handled)\s+(?:on|in)|cross.contact)/i

export interface CompiledAllergenMatcher {
  alias: string
  aliasFolded: string
  lowerAlias: string
  isArabic: boolean
  isNonAscii: boolean
  testRegex: RegExp
  matchRegex: RegExp
  foldedTestRegex: RegExp
  foldedMatchRegex: RegExp
}

function buildBoundaryRegex(needle: string, globalFlag: boolean): RegExp {
  const escaped = escapeRegExp(needle)
  const isArabic = ARABIC_CHAR_RE.test(needle)
  const isNonAscii = NON_ASCII_RE.test(needle)
  if (isArabic) {
    // Allow validated Arabic proclitics + definite article (e.g. ال, والـ, فالـ, بالـ, كالـ, للـ, و)
    // directly after a Unicode non-letter boundary without blind arbitrary prefix stripping.
    const prefixGroup = '(?:[وفبلك]?ال|لل|[وفبلك])?'
    return new RegExp(
      `(?:^|[^\\p{L}\\p{N}])${prefixGroup}${escaped}(?:[^\\p{L}\\p{N}]|$)`,
      globalFlag ? 'igu' : 'iu'
    )
  }
  if (isNonAscii) {
    return new RegExp(
      `(?:^|[^\\p{L}\\p{N}])${escaped}(?:[^\\p{L}\\p{N}]|$)`,
      globalFlag ? 'igu' : 'iu'
    )
  }
  return new RegExp(
    `(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`,
    globalFlag ? 'ig' : 'i'
  )
}

/** Precompile ALL matchers ONCE at module load (zero RegExp creation in hot candidate loops). */
export const COMPILED_ALLERGEN_MATCHERS: Record<Constraint, CompiledAllergenMatcher[]> = (() => {
  const out = {} as Record<Constraint, CompiledAllergenMatcher[]>
  for (const constraint of Object.keys(MULTILINGUAL_ALLERGEN_ALIASES) as Constraint[]) {
    const seen = new Set<string>()
    const matchers: CompiledAllergenMatcher[] = []
    for (const rawAlias of MULTILINGUAL_ALLERGEN_ALIASES[constraint]) {
      const norm = normalizeIngredientText(rawAlias)
      const folded = foldDiacritics(norm)
      if (!norm || seen.has(folded)) continue
      seen.add(folded)
      matchers.push({
        alias: norm,
        aliasFolded: folded,
        lowerAlias: norm.toLowerCase(),
        isArabic: ARABIC_CHAR_RE.test(norm),
        isNonAscii: NON_ASCII_RE.test(norm),
        testRegex: buildBoundaryRegex(norm, false),
        matchRegex: buildBoundaryRegex(norm, true),
        foldedTestRegex: buildBoundaryRegex(folded, false),
        foldedMatchRegex: buildBoundaryRegex(folded, true),
      })
    }
    out[constraint] = matchers
  }
  return out
})()

/**
 * Validated German & compound allergen word detector.
 * Only allows curated compound combinations around verified allergen roots so unrelated
 * words like `Butterblume` or `Kakaobutter` never false-positive.
 */
const GERMAN_COMPOUND_RULES: Array<{ constraint: Constraint; label: string; regex: RegExp }> = [
  {
    constraint: 'tree_nut',
    label: 'German/EU tree-nut compound',
    regex: /(?:^|[^\p{L}\p{N}])(?:mandel|cashew|kaschu|haselnuss|walnuss|pistazien|pekan|paranuss|macadamia)(?:mus|mehl|creme|kreme|paste|pulver|stücke|stuecke|stückchen|stueckchen|splitter|kern|kerne|öl|oel|mark|flocken|stück|brot|milch|nuss|nüsse|nussen|nüssen)(?=[^\p{L}\p{N}]|$)/iu,
  },
  {
    constraint: 'peanut',
    label: 'German peanut compound',
    regex: /(?:^|[^\p{L}\p{N}])(?:erdnuss)(?:mus|mehl|creme|paste|butter|protein|öl|oel|kerne|stücke|stuecke|flocken|mark)(?=[^\p{L}\p{N}]|$)/iu,
  },
  {
    constraint: 'soy',
    label: 'German soy compound',
    regex: /(?:^|[^\p{L}\p{N}])(?:soja)(?:proteinisolat|proteinkonzentrat|protein|eiweiß|eiweiss|mehl|lecithin|lecithine|lezithin|öl|oel|flocken|extrakt|sauce|soße|sosse|milch|drink|bohne|bohnen)(?=[^\p{L}\p{N}]|$)/iu,
  },
  {
    constraint: 'milk',
    label: 'German dairy/lactose compound',
    regex: /(?:^|[^\p{L}\p{N}])(?:vollmilch|magermilch|buttermilch|kondensmilch|trockenmilch|süßmolken|suessmolken|susmolken|molken|molke|milch)(?:pulver|zucker|eiweiß|eiweiss|protein|proteinkonzentrat|fett|säure|saeure|erzeugnis|serum|creme|schokolade)?(?=[^\p{L}\p{N}]|$)/iu,
  },
]

const COMPILED_FREE_FROM_CLAIM_REGEXES: Record<Constraint, RegExp> = (() => {
  const out = {} as Record<Constraint, RegExp>
  for (const constraint of Object.keys(MULTILINGUAL_ALLERGEN_ALIASES) as Constraint[]) {
    const escapedTerms = [...new Set(
      MULTILINGUAL_ALLERGEN_ALIASES[constraint]
        .map((a) => foldDiacritics(normalizeIngredientText(a)))
        .filter((a) => a.length >= 3)
    )].map(escapeRegExp)
    const alternation = escapedTerms.join('|')
    out[constraint] = new RegExp(
      `(?:free\\s+from|does\\s+not\\s+contain|contains\\s+no|without|no\\s+added|no|sans|ohne|frei\\s+von|خال[ٍي]?\\s+من|بدون)\\s+(?:${alternation})(?:s)?\\b|\\b(?:${alternation})(?:[- ]?free|less|frei)\\b`,
      'iu'
    )
  }
  return out
})()

export function getPrecompiledFreeFromRegex(constraint: Constraint): RegExp | null {
  return COMPILED_FREE_FROM_CLAIM_REGEXES[constraint] || null
}

/** Single pre-normalized representation per product so screening loops never re-normalize repeatedly. */
export interface NormalizedIngredientSurface {
  raw: string
  normalized: string
  folded: string
  truncatedByLengthLimit: boolean
}

export function prepareNormalizedSurface(raw: string): NormalizedIngredientSurface {
  const safeRaw = raw || ''
  const truncatedByLengthLimit = safeRaw.length > MAX_INGREDIENT_SCREEN_CHARS
  const clipped = truncatedByLengthLimit ? safeRaw.slice(0, MAX_INGREDIENT_SCREEN_CHARS) : safeRaw
  const normalized = normalizeIngredientText(clipped)
  return {
    raw: safeRaw,
    normalized,
    folded: foldDiacritics(normalized),
    truncatedByLengthLimit,
  }
}

function isContextualExceptionForHit(
  hay: string,
  foldedHay: string,
  matchIndex: number,
  matchLength: number,
  lowerNeedle: string,
  constraint?: Constraint
): boolean {
  const start = Math.max(0, matchIndex - 42)
  const preceding = foldedHay.slice(start, matchIndex)
  const following = foldedHay.slice(matchIndex + matchLength, matchIndex + matchLength + 42)
  const afterIncludeSelf = foldedHay.slice(matchIndex, matchIndex + matchLength + 16)

  // Non-dairy plant/nut/fruit butters (`cocoa butter`, `shea butter`, `mandelbutter`, `زبدة الكاكاو`)
  if (lowerNeedle === 'butter' || lowerNeedle === 'beurre' || lowerNeedle === 'زبدة') {
    if (
      /(?:cocoa|cacao|shea|peanut|almond|cashew|hazelnut|walnut|pecan|pistachio|sunflower|sesame|pumpkin|soy|soya|coconut|apple|mango|kokum|illipe|sal|nut|seed|body|kakao|mandel|erdnuss|karite)\s*$/.test(preceding) ||
      /^\s*(?:ال)?(?:كاكاو|شيا|فول\s+سوداني|لوز|كاجو|بندق|فستق|سمسم|نباتي|جوز\s+الهند)/.test(following)
    ) {
      return true
    }
  }

  // Plant-based milks (`coconut milk`, `almond milk`, `oat milk`, `Mandelmilch`, `Hafermilch`, `حليب جوز الهند`, `حليب اللوز`)
  if (lowerNeedle === 'milk' || lowerNeedle === 'lait' || lowerNeedle === 'milch' || lowerNeedle === 'حليب' || lowerNeedle === 'لبن') {
    if (
      /(?:coco|coconut|almond|oat|soy|soya|rice|cashew|hazelnut|hemp|pea|plant|amande|avoine|soja|riz|kokos|mandel|hafer|reis|boisson)\s*$/.test(preceding) ||
      /^\s*(?:من\s+)?(?:جوز\s+الهند|اللوز|لوز|الشوفان|شوفان|الصويا|صويا|الأرز|ارز|الكاجو|كاجو|البندق|بندق|نباتي)/.test(following) ||
      /^\s*(?:de|d')\s*(?:coco|noix\s+de\s+coco|amande|amandes|avoine|soja|riz|noisette)/.test(following)
    ) {
      return true
    }
  }

  // Arabic `جوز الهند` (coconut) and `جوزة الطيب` (nutmeg) are NOT tree nuts!
  if ((constraint === 'tree_nut' || !constraint) && (lowerNeedle === 'جوز' || lowerNeedle === 'nut' || lowerNeedle === 'nuts')) {
    if (
      lowerNeedle === 'جوز' &&
      /^\s*(?:ال)?هند|^\s*الطيب/.test(following)
    ) {
      return true
    }
    if (
      (lowerNeedle === 'nut' || lowerNeedle === 'nuts') &&
      /(?:coco|shea|cola|kola|butter|chest|pea|wal|hazel|brazil|pine|macadamia|ground|monkey|betel|tiger|water|donut|dough)\s*$/.test(preceding)
    ) {
      return true
    }
  }

  // Explicit negative assertions ("free from X", "sans X", "ohne X", "بدون X", "خالي من X", "X-free")
  if (/(?:free\s+from|no\s+added|no|without|does\s+not\s+contain|contains\s+no|0%|zero|sans|ohne|frei\s+von|بدون|خال[ٍي]?\s+من)\s*$/.test(preceding)) {
    return true
  }
  if (/[- ]?free\b|less\b|frei\b/i.test(afterIncludeSelf)) {
    return true
  }

  return false
}

/** Checks if a precompiled matcher hits inside a pre-normalized surface with contextual & negation filtering. */
export function matchCompiledAllergenOnSurface(
  surface: NormalizedIngredientSurface,
  matcher: CompiledAllergenMatcher,
  constraint: Constraint,
  ignoreNegationAndContext: boolean = false
): boolean {
  if (!surface.normalized) return false
  if (!matcher.testRegex.test(surface.normalized) && !matcher.foldedTestRegex.test(surface.folded)) {
    return false
  }
  if (ignoreNegationAndContext) return true

  const tryRegex = (hay: string, foldedHay: string, re: RegExp) => {
    re.lastIndex = 0
    for (const m of hay.matchAll(re)) {
      const idx = m.index ?? 0
      if (!isContextualExceptionForHit(hay, foldedHay, idx, m[0].length, matcher.lowerAlias, constraint)) {
        return true
      }
    }
    return false
  }

  return (
    tryRegex(surface.normalized, surface.folded, matcher.matchRegex) ||
    tryRegex(surface.folded, surface.folded, matcher.foldedMatchRegex)
  )
}

/** Checks curated German/EU compound words on a normalized surface (without double-counting plant milk exceptions). */
export function matchGermanCompoundOnSurface(
  surface: NormalizedIngredientSurface,
  constraint: Constraint
): string | null {
  if (!surface.normalized) return null
  for (const rule of GERMAN_COMPOUND_RULES) {
    if (rule.constraint !== constraint) continue
    const m = surface.normalized.match(rule.regex) || surface.folded.match(rule.regex)
    if (!m) continue
    const hitWord = foldDiacritics(m[0]).trim()
    // Kokosmilch / Mandelmilch / Hafermilch / Sojamilch never hit dairy milk
    if (constraint === 'milk' && /^(?:kokosmilch|mandelmilch|hafermilch|sojamilch|reismilch)/.test(hitWord)) {
      continue
    }
    if (constraint === 'tree_nut' && /^(?:kokosnuss|kokosnusse|kokosnüsse)/.test(hitWord)) {
      continue
    }
    return hitWord
  }
  return null
}

/**
 * Checks whether an ingredient text uses a script outside verified 17-language coverage
 * (e.g. CJK, Korean Hangul, Thai, Hebrew, Cyrillic). Fail-closed -> NEEDS_REVIEW / REQUIRES_LANGUAGE_REVIEW.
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
  'no explicit allergen tags in public record',
  'no explicit allergen tags',
  'no explicit allergen tags.',
  'no explicit allergen declaration recorded.',
  'no explicit allergen declaration recorded',
  'ingredients not recorded in internal cache entry.',
  'ingredient list unpopulated in public database record.',
  'none',
  'none.',
  'n/a',
  'na',
  'unknown',
  'missing',
  'not available',
  'not specified',
  '-',
  '--',
])

export const PLACEHOLDER_INGREDIENTS_STATEMENTS = new Set([
  'ingredient list unpopulated in public database record.',
  'ingredients not recorded in internal cache entry.',
  'ingredients not recorded.',
  'none',
  'n/a',
  'na',
  'unknown',
  'missing',
  'not available',
  '-',
  '--',
])

export function isPlaceholderAllergenStatement(statement: string): boolean {
  const norm = (statement || '').trim().toLowerCase()
  if (!norm) return true
  if (PLACEHOLDER_ALLERGEN_DECLARATIONS.has(norm)) return true
  if (/^no explicit allergen (?:tags|declaration)/i.test(norm)) return true
  return false
}

export function isPlaceholderIngredientsText(ingredients: string): boolean {
  const norm = (ingredients || '').trim().toLowerCase()
  if (!norm) return true
  return PLACEHOLDER_INGREDIENTS_STATEMENTS.has(norm)
}

export function isTruncatedIngredientsText(ingredients: string): boolean {
  const s = (ingredients || '').trim()
  if (!s) return true
  if (s.length > MAX_INGREDIENT_SCREEN_CHARS) return true
  if (/(?:\.\.\.|…|\[truncated\]|\[incomplete\]|\betc\.?$)/i.test(s)) return true
  return false
}

/**
 * Evaluates whether public/catalog ingredient + allergen metadata satisfies minimum
 * label completeness without relying on unsafe length shortcuts (`length >= 8`).
 */
export function assessLabelEvidenceCompleteness(
  ingredients: string,
  allergenStatement: string,
  requireNonPlaceholderAllergenStatement: boolean = true
): {
  complete: boolean
  reasons: string[]
} {
  const reasons: string[] = []
  const ing = (ingredients || '').trim()
  const stmt = (allergenStatement || '').trim()

  if (isPlaceholderIngredientsText(ing)) {
    reasons.push('Ingredient list is missing or contains placeholder text.')
  } else {
    if (isTruncatedIngredientsText(ing)) {
      reasons.push('Ingredient list appears truncated or incomplete.')
    }
    const tokens = normalizeIngredientText(ing)
      .split(/[,;]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
    // Either multiple distinct ingredient clauses OR substantial single-item declaration >= 12 chars
    if (tokens.length < 2 && ing.length < 12) {
      reasons.push('Ingredient list is too sparse to verify full formulation.')
    }
  }

  if (requireNonPlaceholderAllergenStatement && isPlaceholderAllergenStatement(stmt)) {
    reasons.push('Explicit allergen declaration is missing or placeholder.')
  }

  return {
    complete: reasons.length === 0,
    reasons,
  }
}
