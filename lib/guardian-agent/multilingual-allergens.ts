/**
 * ScanSafe Guardian AI 2.3.10 — Canonical Universal Fail-Closed Multilingual Allergen KB
 *
 * Single authoritative, versioned vocabulary and precompiled matching pipeline shared
 * across deterministic verifier, canonical eligibility engine, approval gate, Smart Swap,
 * Autonomous Agent, public search, and mobile contracts.
 *
 * Key 2.3.9 upgrades:
 * - Separate-field multilingual analysis (`analyzeMultilingualProductEvidence`) scanning
 *   ingredients, translatedIngredients, allergenStatement, precautionaryStatement,
 *   ocrText, manufacturerAllergenInfo, userConfirmedEvidence, and additionalSafetyEvidence.
 * - Reviewed safety triggers for Russian, Chinese, Japanese, and Korean while keeping
 *   Cyrillic/CJK/Hangul/Thai/Hebrew classified as partial-coverage scripts (fail closed to
 *   REQUIRES_LANGUAGE_REVIEW whenever not already excluded by an active restriction).
 * - Semantic prefixed & nested placeholder detection (e.g. `Contains: No explicit allergen tags
 *   in public record.`, `Allergens: Unknown`, `Contains: N/A`, `See packaging`, `Refer to manufacturer`)
 *   while preserving controlled explicit negative declarations (`Contains: None declared.`).
 *
 * Full-coverage verified languages (17):
 *   en, ar, de, fr, es, it, pt, nl, fi, sv, da, no, pl, tr, el, hi, gu
 *
 * References: EU Regulation (EU) No 1169/2011 Annex II, US FALCPA / FASTER Act,
 * GCC/GSO 9:2013 & UAE Food Law, FSSAI Food Safety Regulations.
 * Note: Automated dictionary screening never guarantees 100% medical safety.
 */

import type { Constraint } from './orchestrator/types'

export const ALLERGEN_KB_VERSION = '2.3.10'

export const MAX_INGREDIENT_SCREEN_CHARS = 12000

export const SUPPORTED_ALLERGEN_LANGUAGES = [
  'en', 'ar', 'de', 'fr', 'es', 'it', 'pt', 'nl',
  'fi', 'sv', 'da', 'no', 'pl', 'tr', 'el', 'hi', 'gu',
] as const

export const PARTIAL_COVERAGE_ALERT_SCRIPTS = [
  'Tamil',
  'Bengali',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Gurmukhi',
  'CJK / Japanese',
  'Korean Hangul',
  'Thai',
  'Hebrew',
  'Cyrillic',
  'Non-verified Unicode script',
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
const CJK_OR_HANGUL_CHAR_RE = /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/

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
    // reviewed partial-coverage triggers (ru / zh / ja / ko / ta / bn / id-ms / etc.)
    'арахис', 'арахиса', 'арахисом', 'арахисовая паста',
    '花生', '落花生', '花生酱',
    'ピーナッツ',
    '땅콩',
    'வேர்க்கடலை', 'நிலக்கடலை',
    'চিনাবাদাম',
    'kacang tanah', 'selai kacang',
    'đậu phộng', 'lạc',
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
    // reviewed partial-coverage triggers (ru / zh / ja / ko / ta / bn / id-ms / etc.)
    'орехи', 'орехов', 'орех', 'миндаль', 'миндаля', 'кешью', 'фундук', 'фундука', 'грецкий орех', 'грецкие орехи', 'фисташки', 'фисташек', 'пекан', 'макадамия',
    '坚果', '木本坚果', '杏仁', '巴旦木', '腰果', '核桃', '榛子', '开心果', '夏威夷果', '碧根果',
    'アーモンド', 'カシューナッツ', 'くるみ', 'クルミ', 'ヘーゼルナッツ', 'ピスタチオ', 'マカダミアナッツ', 'ナッツ',
    '견과류', '캐슈넛', '아몬드', '호두', '헤이즐넛', '피스타치오',
    'முந்திரி', 'பாதாம்', 'பிஸ்தா', 'வால்நட்', 'கொட்டைகள்', 'மரக்கொட்டை',
    'কাজু', 'কাজুবাদাম', 'বাদাম', 'পেস্তা', 'আখরোট',
    'kacang mete', 'kacang mede', 'kacang almond', 'kacang kenari', 'kacang hazelnut', 'kacang pistachio', 'kacang pohon', 'kacang-kacangan', 'kacang', 'kemiri',
    'hạt điều', 'hạnh nhân', 'óc chó',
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
    // reviewed partial-coverage triggers (ru / zh / ja / ko / ta / bn / id-ms / te / ml / kn / pa / vi / sw)
    'молоко', 'молока', 'молоком', 'молочный', 'молочного', 'сухое молоко', 'сливки', 'сливок', 'сливочное масло', 'масло сливочное', 'казеин', 'сыворотка', 'молочная сыворотка', 'лактоза', 'сыр',
    '牛奶', '牛乳', '奶粉', '全脂奶粉', '脱脂奶粉', '乳制品', '乳成分', '乳清', '酪蛋白', '黄油', '奶油', '奶酪', '乳糖',
    '全粉乳', '脱脂粉乳', 'ホエイ', 'カゼイン', 'バター', 'チーズ', 'クリーム', '生クリーム',
    '우유', '유당', '유청', '카제인', '버터', '치즈', '분유',
    'பால்', 'பால் பவுடர்', 'பால் பொருட்கள்', 'வெண்ணெய்', 'நெய்', 'தயிர்', 'பனீர்', 'மோர்', 'லாக்டோஸ்',
    'দুধ', 'গুঁড়ো দুধ', 'দুগ্ধজাত', 'মাখন', 'ঘি', 'পনির', 'দই', 'ছানা', 'হোয়ে', 'ল্যাকটোজ',
    'পালে', 'పాలు', 'പാൽ', 'ಹಾಲು', 'ਦੁੱਧ',
    'susu', 'susu bubuk', 'bubuk susu', 'susu skim', 'susu full cream', 'lemak susu', 'padatan susu', 'protein susu', 'gula susu', 'tenusu', 'serbuk susu', 'mentega', 'keju', 'laktosa', 'dadih', 'krim susu',
    'sữa', 'sữa bột', 'bơ sữa', 'maziwa',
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
    'яйцо', 'яйца', 'яиц', 'яичный', 'яичный порошок', 'альбумин',
    '鸡蛋', '蛋类', '全蛋', '蛋清', '蛋黄', '鸡蛋白',
    '卵', '鶏卵', '卵白', '卵黄',
    '달걀', '계란', '난백',
    'முட்டை', 'ডিম', 'telur', 'trứng',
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
    // reviewed partial-coverage triggers (ru / zh / ja / ko / ta / bn / id-ms / vi)
    'соя', 'сои', 'сою', 'соевый', 'соевый лецитин', 'соевого лецитина', 'соевый белок', 'изолят соевого белка', 'соевая мука',
    '大豆', '黄豆', '大豆卵磷脂', '大豆蛋白', '豆粉',
    '大豆レシチン', '大豆たんぱく',
    '대두', '대두레시틴', '콩',
    'சோயா', 'சோயா லெசித்தின்', 'சோயாபீன்',
    'সয়া', 'সয়াবিন', 'সয়া লেসিথিন',
    'kedelai', 'kacang kedelai', 'lesitin kedelai', 'protein kedelai', 'tepung kedelai', 'soya lesitin',
    'đậu nành', 'đậu tương',
  ],
  wheat: [
    'wheat', 'wheat flour', 'whole wheat', 'maida', 'semolina', 'durum', 'atta', 'spelt', 'farina', 'couscous', 'bulgur', 'graham', 'emmer', 'einkorn',
    'blé', 'farine de blé', 'froment', 'weizen', 'weizenmehl', 'weizenstärke', 'weizeneiweiß', 'dinkel', 'trigo', 'frumento', 'grano', 'tarwe', 'tarwemeel',
    'vehnä', 'vehnäjauho', 'vete', 'vetemjöl', 'hvede', 'hvedemel', 'hvete', 'hvetemel',
    'pszenica', 'mąka pszenna', 'buğday', 'buğday unu', 'σιτάρι',
    'قمح', 'دقيق القمح', 'سميد', 'برغل',
    'गेहूं', 'મેંદો', 'ઘઉં',
    'пшеница', 'пшеницы', 'пшеничная мука', 'пшеничный',
    '小麦', '小麦粉', '밀', '밀가루',
    'கோதுமை', 'গম', 'ময়দা', 'gandum', 'tepung terigu', 'lúa mì',
  ],
  gluten: [
    'gluten', 'wheat', 'barley', 'rye', 'malt', 'triticale', 'spelt', 'brewer\'s yeast',
    'blé', 'orge', 'seigle', 'weizen', 'weizenmehl', 'gerste', 'gerstenmalz', 'roggen', 'malz',
    'cebada', 'centeno', 'orzo', 'segale',
    'gerst', 'rogge', 'ohra', 'ruis', 'korn', 'råg', 'byg', 'rug', 'jęczmień', 'żyto', 'arpa', 'çavdar',
    'γλουτένη', 'κριθάρι',
    'جلوتين', 'غلوتين', 'قمح', 'شعير', 'جاودار', 'شوفان غير خال من الجلوتين',
    'ग्लूटेन', 'जौ', 'ગ્લુટેન',
    'глютен', 'пшеница', 'ячмень', 'рожь', 'солод',
    '麸质', '面筋', '小麦', '大麦', '黑麦', 'グルテン', '글루텐',
  ],
  sesame: [
    'sesame', 'sesames', 'sesame seed', 'sesame seeds', 'tahini', 'til seeds', 'gingelly', 'sesamum',
    'sésame', 'graines de sésame', 'sesam', 'sesamsamen', 'sesammus', 'sesamöl',
    'sésamo', 'ajonjolí', 'sesamo', 'gergelim', 'sesamzaad', 'seesami', 'sezam', 'susam', 'σουσάμι',
    'سمسم', 'بذور السمسم', 'طحينة', 'راشي',
    'तिल', 'તલ',
    'кунжут', 'кунжута', 'кунжутное масло', 'тахини',
    '芝麻', 'ごま', 'ゴマ', '胡麻', '참깨',
    'எள்', 'তিল', 'wijen', 'bijan', 'mè', 'vừng',
  ],
  crustacean: ['crustacean', 'crustaceans', 'shellfish', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish', 'krill', 'crustacés', 'krebstiere', 'crevette', 'gambas', 'قشريات', 'روبيان', 'جمبري', 'كابوريا', 'ракообразные', 'креветки', 'креветок', 'краб', '甲壳类', 'えび', 'エビ', 'かに', 'カニ', '새우', '갑각류'],
  fish: ['fish', 'fishes', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'tilapia', 'halibut', 'trout', 'surimi', 'poisson', 'fisch', 'pescado', 'pesce', 'peixe', 'vis', 'kala', 'fisk', 'ryba', 'balık', 'ψάρι', 'سمك', 'أسماك', 'تونة', 'سلمون', 'मछली', 'માછલી', 'рыба', 'рыбы', '鱼类', '생선', '어류'],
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
  /(?:may\s+contain|traces?\s+of|peut\s+contenir|traces?\s+[eé]ventuelles?|kann\s+spuren\s+(?:von\s+)?enthalten|spuren\s+von|kann\s+.*?\s+enthalten\s+sein|puede\s+contener|trazas?\s+de|pu[oò]\s+contenere|tracce\s+di|pode\s+conter|vest[ií]gios\s+de|kan\s+sporen\s+bevatten|saattaa\s+sis[aä]lt[aä][aä]|kan\s+inneh[aå]lla\s+sp[aå]r|kan\s+indeholde\s+spor|kan\s+inneholde\s+spor|mo[zż]e\s+zawiera[cć]|izler\s+i[cç]erebilir|ενδέχεται\s+να\s+περιέχει|قد\s+يحتوي(?:\s+على)?|آثار\s+من|تم\s+تصنيعه\s+في\s+منشأ[ةه]\s+تتعامل\s+مع|في\s+منشأ[ةه]\s+تتعامل\s+مع|может\s+содержать|следы(?:\s+других)?|на\s+(?:одном|том\s+же)\s+оборудовании|可能含有|或含有|生产(?:线|车间|设备).*?也(?:生产|加工)|同じ(?:製造ライン|工場|設備)|(?:含む|使用した)製品を(?:製造|生産)|コンタミネーション|혼입\s*가능|같은\s*(?:제조시설|생산라인)|dapat\s+mengandung|mungkin\s+mengandung|bisa\s+mengandung|mungkin\s+mengandungi|có\s+thể\s+chứa|shared\s+(?:equipment|facility|line)|(?:manufactured|processed|made|produced|packaged|handled)\s+(?:on|in)|cross.contact)/iu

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
  // CJK & Korean Hangul scripts often omit inter-word spaces (e.g. 含有牛奶, 卵を含む, 우유함유).
  if (CJK_OR_HANGUL_CHAR_RE.test(needle)) {
    return new RegExp(escaped, globalFlag ? 'igu' : 'iu')
  }
  const isArabic = ARABIC_CHAR_RE.test(needle)
  const isNonAscii = NON_ASCII_RE.test(needle)
  if (isArabic) {
    // Allow validated Arabic proclitics + definite article (e.g. ال, والـ, فالـ, بالـ, كالـ, للـ, و)
    // directly after a Unicode non-letter boundary without blind arbitrary prefix stripping.
    const prefixGroup = '(?:[وفبلك]?ال|لل|[وفبلك])?'
    return new RegExp(
      `(?:^|[^\\p{L}\\p{N}\\p{M}])${prefixGroup}${escaped}(?:[^\\p{L}\\p{N}\\p{M}]|$)`,
      globalFlag ? 'igu' : 'iu'
    )
  }
  if (isNonAscii) {
    // Include \p{M} (combining vowel signs / virama in Indic & Tamil/Bengali scripts) in word boundary checks.
    return new RegExp(
      `(?:^|[^\\p{L}\\p{N}\\p{M}])${escaped}(?:[^\\p{L}\\p{N}\\p{M}]|$)`,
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
  if (lowerNeedle === 'butter' || lowerNeedle === 'beurre' || lowerNeedle === 'زبدة' || lowerNeedle === 'バター' || lowerNeedle === '黄油') {
    if (
      /(?:cocoa|cacao|shea|peanut|almond|cashew|hazelnut|walnut|pecan|pistachio|sunflower|sesame|pumpkin|soy|soya|coconut|apple|mango|kokum|illipe|sal|nut|seed|body|kakao|mandel|erdnuss|karite|ココア|カカオ|アーモンド|ピーナッツ|シア|可可|坚果|腰果|花生)\s*$/.test(preceding) ||
      /^\s*(?:ال)?(?:كاكاو|شيا|فول\s+سوداني|لوز|كاجو|بندق|فستق|سمسم|نباتي|جوز\s+الهند)/.test(following)
    ) {
      return true
    }
  }

  // Plant-based milks (`coconut milk`, `almond milk`, `oat milk`, `Mandelmilch`, `Hafermilch`, `حليب جوز الهند`, `حليب اللوز`)
  if (lowerNeedle === 'milk' || lowerNeedle === 'lait' || lowerNeedle === 'milch' || lowerNeedle === 'حليب' || lowerNeedle === 'لبن' || lowerNeedle === '牛乳' || lowerNeedle === '牛奶') {
    if (
      /(?:coco|coconut|almond|oat|soy|soya|rice|cashew|hazelnut|hemp|pea|plant|amande|avoine|soja|riz|kokos|mandel|hafer|reis|boisson|椰|杏仁|燕麦|豆|ココナッツ|アーモンド|オーツ|豆)\s*$/.test(preceding) ||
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

const UNVERIFIED_UNICODE_SCRIPT_LETTER_RE =
  /(?![\p{Script=Latin}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Gujarati}\p{Script=Greek}])\p{L}/u

const SCRIPT_DETECTORS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Tamil', regex: /[\u0B80-\u0BFF]/ },
  { label: 'Bengali', regex: /[\u0980-\u09FF]/ },
  { label: 'Telugu', regex: /[\u0C00-\u0C7F]/ },
  { label: 'Kannada', regex: /[\u0C80-\u0CFF]/ },
  { label: 'Malayalam', regex: /[\u0D00-\u0D7F]/ },
  { label: 'Gurmukhi', regex: /[\u0A00-\u0A7F]/ },
  { label: 'CJK / Japanese', regex: /[\u4E00-\u9FFF\u3040-\u30FF]/ },
  { label: 'Korean Hangul', regex: /[\uAC00-\uD7AF]/ },
  { label: 'Thai', regex: /[\u0E00-\u0E7F]/ },
  { label: 'Hebrew', regex: /[\u0590-\u05FF]/ },
  { label: 'Cyrillic', regex: /[\u0400-\u04FF]/ },
]

/**
 * Checks whether an ingredient/allergen text uses ANY Unicode script outside verified
 * 17-language full coverage (allowlist: Latin, Arabic, Devanagari, Gujarati, Greek).
 * Automatically fails closed for Tamil, Bengali, Telugu, Kannada, Malayalam, CJK, Cyrillic,
 * Hangul, Thai, Hebrew, and ANY other non-verified Unicode script.
 */
export function detectUnsupportedIngredientLanguage(rawText: string): {
  unsupported: boolean
  detectedScript: string | null
  detectedScripts: string[]
} {
  const s = (rawText || '').trim()
  if (!s) return { unsupported: false, detectedScript: null, detectedScripts: [] }
  const detectedScripts: string[] = []
  for (const det of SCRIPT_DETECTORS) {
    if (det.regex.test(s)) {
      detectedScripts.push(det.label)
    }
  }
  if (detectedScripts.length === 0 && UNVERIFIED_UNICODE_SCRIPT_LETTER_RE.test(s)) {
    detectedScripts.push('Non-verified Unicode script')
  }
  return {
    unsupported: detectedScripts.length > 0,
    detectedScript: detectedScripts.length > 0 ? detectedScripts.join(', ') : null,
    detectedScripts,
  }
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
  'allergen information unavailable',
  'allergen information not available',
  'no data provided',
  'not specified',
  'see packaging',
  'refer to manufacturer',
  'none',
  'none.',
  'n/a',
  'na',
  'unknown',
  'missing',
  'not available',
  '-',
  '--',
])

export const PLACEHOLDER_INGREDIENTS_STATEMENTS = new Set([
  'ingredient list unpopulated in public database record.',
  'ingredients not recorded in internal cache entry.',
  'ingredients not recorded.',
  'ingredients unknown',
  'no data provided',
  'not specified',
  'see packaging',
  'refer to manufacturer',
  'none',
  'n/a',
  'na',
  'unknown',
  'missing',
  'not available',
  '-',
  '--',
])

const EXPLICIT_NEGATIVE_DECLARATION_RE =
  /^(?:allergens?\s*[:\-–—]\s*)?(?:(?:contains?|enth[äa]lt|contient|contiene)\s*[:\-–—]\s*none(?:\s+(?:declared|stated|listed|present|known))?|none\s+(?:declared|stated|listed|present|known)|no\s+declared\s+(?:major\s+)?allergens?(?:\s+(?:declared|listed|present|found|known))?)(?:\s*[.;,]\s*(?!not\s+specified|unknown|n\s*\/\s*a|see\s+packaging|refer\s+to\s+manufacturer).*)?$/i

const LEADING_DECLARATION_PREFIX_RE =
  /^(?:allergen\s+(?:info|information|statement|declaration)|allergens?|contains?|may\s+contain(?:\s+traces?\s+of)?|traces?\s+of|enth[äa]lt|contient|contiene|bevat|sis[äa]lt[äa][äa]|inneh[aå]ller|يحتوي\s+على)\s*[:\-–—]\s*/i

const SEMANTIC_PLACEHOLDER_BODY_RES: RegExp[] = [
  /^no\s+explicit\s+allergen\s+(?:tags|declaration|info|information)(?:\s+in\s+public\s+record)?\.?$/i,
  /^(?:allergen\s+(?:info|information|declaration)\s+)?(?:is\s+)?(?:unavailable|not\s+available|not\s+specified|not\s+declared|not\s+listed|not\s+provided|not\s+verified|unknown|missing|unrecorded|unverified)\.?$/i,
  /^(?:ingredients?\s+(?:list|info|information)?\s+)?(?:is\s+)?(?:unavailable|not\s+available|not\s+specified|unknown|missing|unrecorded|unpopulated(?:\s+in\s+public\s+database\s+record)?)\.?$/i,
  /^no\s+(?:data|info|information)\s*(?:provided|available|recorded|found)?\.?$/i,
  /^(?:see|check|refer\s+to|consult)\s+(?:packaging|package|label|physical\s+label|manufacturer)\.?$/i,
  /^ingredients?\s+not\s+recorded(?:\s+in\s+internal\s+cache\s+entry)?\.?$/i,
  /^(?:none|n\s*\/\s*a|na|tbd|tba|-+|--+|\?+|nil)\.?$/i,
]

function stripDeclarationPrefixes(input: string): string {
  let current = input.trim()
  for (let i = 0; i < 4; i++) {
    const next = current.replace(LEADING_DECLARATION_PREFIX_RE, '').trim()
    if (next === current) break
    current = next
  }
  return current
}

export function isTruncatedStatementText(statement: string): boolean {
  const s = (statement || '').trim()
  if (!s) return true
  if (s.length > MAX_INGREDIENT_SCREEN_CHARS) return true
  if (/(?:\.\.\.|…|\[truncated\]|\[incomplete\])\s*$/i.test(s)) return true
  if (/^(?:may\s+contain|contains|allergens?)\s*[:\-–—.]*$/i.test(s)) return true
  return false
}

export function isPlaceholderAllergenStatement(statement: string): boolean {
  const raw = (statement || '').trim()
  if (!raw) return true
  if (isTruncatedStatementText(raw)) return true

  // Preserve controlled benchmark explicit negative declarations (e.g. "Contains: None", "Contains: None declared.", "None stated")
  if (EXPLICIT_NEGATIVE_DECLARATION_RE.test(raw)) return false

  const norm = raw.toLowerCase().replace(/\s+/g, ' ')
  if (PLACEHOLDER_ALLERGEN_DECLARATIONS.has(norm)) return true

  const body = stripDeclarationPrefixes(raw)
  if (!body) return true

  const segments = [
    body,
    ...body.split(/[;—–|/]+|(?:\s+-\s+)/).map((part) => stripDeclarationPrefixes(part)).filter(Boolean),
  ]

  for (const seg of segments) {
    const segNorm = seg.toLowerCase().replace(/\s+/g, ' ').trim()
    if (!segNorm) continue
    if (PLACEHOLDER_ALLERGEN_DECLARATIONS.has(segNorm)) return true
    if (SEMANTIC_PLACEHOLDER_BODY_RES.some((re) => re.test(segNorm))) return true
  }

  return false
}

export function isPlaceholderIngredientsText(ingredients: string): boolean {
  const raw = (ingredients || '').trim()
  if (!raw) return true
  const norm = raw.toLowerCase().replace(/\s+/g, ' ')
  if (PLACEHOLDER_INGREDIENTS_STATEMENTS.has(norm)) return true

  const body = stripDeclarationPrefixes(raw)
  if (!body) return true
  const bodyNorm = body.toLowerCase().replace(/\s+/g, ' ')
  if (PLACEHOLDER_INGREDIENTS_STATEMENTS.has(bodyNorm)) return true
  return SEMANTIC_PLACEHOLDER_BODY_RES.some((re) => re.test(bodyNorm))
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

export type EvidenceFieldName =
  | 'ingredients'
  | 'translatedIngredients'
  | 'allergenStatement'
  | 'precautionaryStatement'
  | 'ocrText'
  | 'manufacturerAllergenInfo'
  | 'userConfirmedEvidence'
  | 'additionalSafetyEvidence'

export interface FieldEvidenceAnalysis {
  fieldName: EvidenceFieldName
  originalText: string
  normalizedText: string
  source: string
  detectedScript: string
  detectedScripts: string[]
  languageCoverage: 'FULL_COVERAGE' | 'PARTIAL_COVERAGE' | 'EMPTY'
  matchedAllergens: Constraint[]
  mayContainAllergens: Constraint[]
  matchedOriginalPhrases: string[]
  completeness: 'COMPLETE' | 'PLACEHOLDER' | 'TRUNCATED' | 'EMPTY'
  uncertaintyReason: string | null
  decision: 'EXCLUDED_ALLERGEN' | 'EXCLUDED_PRECAUTIONARY' | 'REQUIRES_LANGUAGE_REVIEW' | 'REQUIRES_LABEL_REVIEW' | 'CLEAR_OR_NON_BLOCKING'
}

export interface MultilingualProductEvidenceInput {
  ingredients?: string | null
  translatedIngredients?: string | null
  allergenStatement?: string | null
  precautionaryStatement?: string | null
  ocrText?: string | null
  manufacturerAllergenInfo?: string | null
  userConfirmedEvidence?: string | null
  additionalSafetyEvidence?: string | null
  evidenceSource?: string | null
  constraints?: Constraint[]
  labelComplete?: boolean | null
}

export interface MultilingualProductEvidenceAnalysis {
  kbVersion: string
  fields: FieldEvidenceAnalysis[]
  detectedScripts: string[]
  unsupportedScriptsDetected: string[]
  containsMatchedAllergens: Constraint[]
  mayContainMatchedAllergens: Constraint[]
  matchedOriginalPhrases: string[]
  hasPlaceholderOrMissingEvidence: boolean
  hasTruncatedEvidence: boolean
  translationMismatchReasons: string[]
  completenessReasons: string[]
  requiresLanguageReview: boolean
  requiresLabelReview: boolean
}

const ALL_CONSTRAINTS_FOR_AUDIT: Constraint[] = [
  'milk', 'peanut', 'tree_nut', 'egg', 'soy', 'wheat', 'gluten',
  'sesame', 'crustacean', 'fish', 'mustard', 'celery', 'lupin', 'mollusc', 'sulphite',
  'jain', 'swaminarayan', 'halal',
]

function scanSurfaceForConstraints(
  surface: NormalizedIngredientSurface,
  constraints: Constraint[],
  ignoreNegationForStatement: boolean
): { matched: Constraint[]; phrases: string[] } {
  const matched: Constraint[] = []
  const phrases: string[] = []
  if (!surface.normalized) return { matched, phrases }

  for (const constraint of constraints) {
    let hitPhrase: string | null = null
    const matchers = COMPILED_ALLERGEN_MATCHERS[constraint] || []
    for (const matcher of matchers) {
      if (matchCompiledAllergenOnSurface(surface, matcher, constraint, ignoreNegationForStatement)) {
        hitPhrase = matcher.alias
        break
      }
    }
    if (!hitPhrase) {
      hitPhrase = matchGermanCompoundOnSurface(surface, constraint)
    }
    if (hitPhrase) {
      matched.push(constraint)
      phrases.push(hitPhrase)
    }
  }
  return { matched, phrases }
}

const UNSUPPORTED_LATIN_INTRODUCER_RE =
  /^\s*(?:mengandung|mengandungi|dapat\s+mengandung|bisa\s+mengandung|mungkin\s+mengandung|tartalmaz|nyomokban|obsahuje|může\s+obsahovat|môže\s+obsahovať|conține|contine|poate\s+conține|sadrži|može\s+sadržavati|vsebuje|sisaldab|satur|sudėtyje|bevat\s+sporen\s+niet_unused)\b/iu

const UNSUPPORTED_LATIN_BODY_MARKER_RE =
  /(?:^|[^\p{L}\p{N}])(?:mengandung|mengandungi|dapat\s+mengandung|mungkin\s+mengandung|bisa\s+mengandung|bahan[- ]bahan|kandungan|gula\s+pasir|lemak\s+nabati|garam\s+dapur|inaweza\s+kuwa\s+na|maziwa|viungo|sukari|tartalmaz|nyomokban|összetevők|összetevok|obsahuje|složení|může\s+obsahovat|môže\s+obsahovať|zloženie|poate\s+conține|conține|contine|sadrži|može\s+sadržavati|sastojci|vsebuje|sestavine|thành\s+phần|có\s+thể\s+chứa|dị\s+ứng|kacang\s+tanah|kacang\s+mete|kedelai|bubuk\s+susu|susu\s+bubuk)(?:[^\p{L}\p{N}]|$)/iu

const VERIFIED_DECLARATION_WORDS = new Set([
  'contains', 'contain', 'allergen', 'allergens', 'allergeninfo', 'information', 'info',
  'may', 'can', 'could', 'might', 'trace', 'traces', 'of', 'the', 'a', 'an', 'and', 'or',
  'in', 'on', 'at', 'by', 'to', 'with', 'for', 'from', 'without', 'no', 'none', 'not',
  'is', 'are', 'be', 'as', 'any', 'all', 'also', 'other', 'only', 'per', 'under', 'into',
  'via', 'same', 'that', 'which', 'both', 'declared', 'stated', 'listed', 'present', 'known',
  'major', 'common', 'product', 'products', 'food', 'foods', 'item', 'manufactured', 'processed',
  'made', 'produced', 'packaged', 'packed', 'handled', 'shared', 'dedicated', 'certified',
  'facility', 'facilities', 'plant', 'factory', 'line', 'lines', 'equipment', 'machinery',
  'handles', 'processes', 'uses', 'claim', 'front', 'pack', 'synthetic', 'package', 'label', 'warning',
  'note', 'derived', 'source', 'sources', 'free', 'pure', '100', 'spices', 'spice', 'coconut',
  'oats', 'oat', 'salt', 'sugar', 'water', 'cocoa', 'cacao', 'oil', 'oils', 'natural', 'flavor',
  'flavour', 'flavoring', 'flavouring', 'flavors', 'flavours', 'extract', 'extracts', 'corn',
  'maize', 'rice', 'potato', 'barley', 'rye', 'cereals', 'containing', 'beans', 'seeds', 'nuts',
  'nut', 'dairy', 'sulphur', 'sulfur', 'dioxide', 'sulphites', 'sulfites', 'crustaceans',
  'molluscs', 'mollusks', 'lupin', 'celery', 'mustard', 'sesame', 'soybeans', 'soy', 'soya',
  'peanuts', 'peanut', 'wheat', 'egg', 'eggs', 'milk', 'gluten', 'fish', 'shellfish', 'tree',
  // Verified 17-language boilerplate words for EU / non-English supported labels
  'enthaelt', 'enthalt', 'kann', 'spuren', 'von', 'enthalten', 'sein', 'milchfrei', 'nussfrei',
  'laktosefrei', 'glutenfrei', 'ohne', 'frei', 'contient', 'peut', 'contenir', 'eventuelles',
  'sans', 'aucun', 'aucune', 'traces', 'laitier', 'contiene', 'puede', 'trazas', 'sin',
  'ninguno', 'puo', 'contenere', 'tracce', 'di', 'senza', 'pode', 'conter', 'vestigios',
  'sem', 'kan', 'sporen', 'bevatten', 'zonder', 'saattaa', 'sisaltaa', 'sisaltaa', 'gluteeniton',
  'laktoositon', 'maidoton', 'innehalla', 'innehaller', 'spar', 'utand', 'utan', 'indeholder',
  'inneholder', 'spor', 'uten', 'moze', 'zawierac', 'zawiera', 'sladowe', 'ilosci', 'bez',
  'icerebilir', 'icerir', 'izler', 'yoktur', 'en', 'fr', 'de', 'es', 'it', 'nl', 'pt', 'fi',
  'sv', 'da', 'no', 'pl', 'tr', 'el', 'ar', 'hi', 'gu', 'id',
])

function detectUnresolvedLatinOrLanguage(
  fieldName: EvidenceFieldName,
  text: string
): { unresolved: boolean; reason: string | null } {
  const trimmed = (text || '').trim()
  if (!trimmed) return { unresolved: false, reason: null }

  // Skip placeholder/truncated statements (handled as REQUIRES_LABEL_REVIEW)
  if (fieldName === 'allergenStatement' && (isPlaceholderAllergenStatement(trimmed) || isTruncatedStatementText(trimmed))) {
    return { unresolved: false, reason: null }
  }
  if (fieldName === 'precautionaryStatement' && isTruncatedStatementText(trimmed)) {
    return { unresolved: false, reason: null }
  }

  // Unsupported Latin-script food/allergen language markers (e.g. Indonesian/Malay, Swahili, Romanian, Hungarian, etc.)
  if (UNSUPPORTED_LATIN_INTRODUCER_RE.test(trimmed) || UNSUPPORTED_LATIN_BODY_MARKER_RE.test(trimmed)) {
    return {
      unresolved: true,
      reason: `${fieldName} contains unsupported Latin-script food/allergen wording; manual language review required.`,
    }
  }

  // Inside allergenStatement / precautionaryStatement, ensure EVERY declared Latin term is resolved:
  // either an explicit negative declaration, a known allergen across ANY canonical class, or verified declaration vocab.
  if (fieldName === 'allergenStatement' || fieldName === 'precautionaryStatement') {
    if (EXPLICIT_NEGATIVE_DECLARATION_RE.test(trimmed)) {
      return { unresolved: false, reason: null }
    }
    const stripped = stripDeclarationPrefixes(trimmed)
    const clauses = stripped.split(/[.;,\n/&()]+/).map((c) => c.trim()).filter(Boolean)
    for (const clause of clauses) {
      // Only inspect clauses containing ASCII/Latin letters
      if (!/[a-zA-Z]/.test(clause)) continue
      const clauseSurface = prepareNormalizedSurface(clause)
      const words = foldDiacritics(clauseSurface.normalized)
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/[\s-]+/)
        .filter((w) => w.length >= 2 && !/^\d+$/.test(w))

      // Fast-path O(1) vocabulary check avoids scanning 18 allergen regex suites per clean candidate
      const unknownWords = words.filter((w) => !VERIFIED_DECLARATION_WORDS.has(w))
      if (unknownWords.length === 0) continue

      const knownInAnyClass = scanSurfaceForConstraints(clauseSurface, ALL_CONSTRAINTS_FOR_AUDIT, true)
      if (knownInAnyClass.matched.length > 0) continue

      return {
        unresolved: true,
        reason: `${fieldName} declares unresolved Latin term(s) [${unknownWords.slice(0, 4).join(', ')}]; fail-closed manual language review required.`,
      }
    }
  }

  return { unresolved: false, reason: null }
}

/**
 * Canonical 2.3.9 separate-field multilingual analyzer.
 * Evaluates every supplied evidence field independently, preserving raw text while
 * surfacing script/language gaps, placeholders, truncation, and active allergen matches.
 */
export function analyzeMultilingualProductEvidence(
  input: MultilingualProductEvidenceInput
): MultilingualProductEvidenceAnalysis {
  const constraints = Array.isArray(input.constraints)
    ? input.constraints
    : ALL_CONSTRAINTS_FOR_AUDIT
  const sourceLabel = input.evidenceSource || 'PRODUCT_RECORD'

  const rawFields: Array<{ fieldName: EvidenceFieldName; text: string }> = [
    { fieldName: 'ingredients', text: (input.ingredients || '').trim() },
    { fieldName: 'translatedIngredients', text: (input.translatedIngredients || '').trim() },
    { fieldName: 'allergenStatement', text: (input.allergenStatement || '').trim() },
    { fieldName: 'precautionaryStatement', text: (input.precautionaryStatement || '').trim() },
    { fieldName: 'ocrText', text: (input.ocrText || '').trim() },
    { fieldName: 'manufacturerAllergenInfo', text: (input.manufacturerAllergenInfo || '').trim() },
    { fieldName: 'userConfirmedEvidence', text: (input.userConfirmedEvidence || '').trim() },
    { fieldName: 'additionalSafetyEvidence', text: (input.additionalSafetyEvidence || '').trim() },
  ]

  const fields: FieldEvidenceAnalysis[] = []
  const allScripts = new Set<string>()
  const unsupportedScripts = new Set<string>()
  const containsSet = new Set<Constraint>()
  const mayContainSet = new Set<Constraint>()
  const phraseSet = new Set<string>()
  let hasPlaceholderOrMissingEvidence = false
  let hasTruncatedEvidence = false
  const translationMismatchReasons: string[] = []
  const completenessReasons: string[] = []
  let requiresLanguageReview = false
  let requiresLabelReview = false

  for (const { fieldName, text } of rawFields) {
    if (!text) continue

    const surface = prepareNormalizedSurface(text)
    const scriptCheck = detectUnsupportedIngredientLanguage(text)
    const latinOrArabic = /[a-zA-Z\u0600-\u06FF\u0900-\u097F\u0A80-\u0AFF\u0370-\u03FF]/.test(text)
    const detectedScripts = [
      ...(latinOrArabic ? ['Latin/Supported'] : []),
      ...scriptCheck.detectedScripts,
    ]
    for (const s of detectedScripts) allScripts.add(s)
    for (const u of scriptCheck.detectedScripts) unsupportedScripts.add(u)

    let completeness: FieldEvidenceAnalysis['completeness'] = 'COMPLETE'
    let uncertaintyReason: string | null = null

    if (fieldName === 'ingredients' || fieldName === 'translatedIngredients') {
      if (isPlaceholderIngredientsText(text)) {
        completeness = 'PLACEHOLDER'
        hasPlaceholderOrMissingEvidence = true
        requiresLabelReview = true
        uncertaintyReason = `${fieldName} contains placeholder text.`
        completenessReasons.push(uncertaintyReason)
      } else if (isTruncatedIngredientsText(text) || surface.truncatedByLengthLimit) {
        completeness = 'TRUNCATED'
        hasTruncatedEvidence = true
        requiresLabelReview = true
        uncertaintyReason = `${fieldName} appears truncated or exceeds screen length.`
        completenessReasons.push(uncertaintyReason)
      }
    } else if (fieldName === 'allergenStatement') {
      if (isTruncatedStatementText(text)) {
        completeness = 'TRUNCATED'
        hasTruncatedEvidence = true
        requiresLabelReview = true
        uncertaintyReason = 'allergenStatement appears truncated or incomplete.'
        completenessReasons.push(uncertaintyReason)
      } else if (isPlaceholderAllergenStatement(text)) {
        completeness = 'PLACEHOLDER'
        hasPlaceholderOrMissingEvidence = true
        requiresLabelReview = true
        uncertaintyReason = 'allergenStatement is missing or placeholder.'
        completenessReasons.push(uncertaintyReason)
      }
    } else if (fieldName === 'precautionaryStatement') {
      if (isTruncatedStatementText(text)) {
        completeness = 'TRUNCATED'
        hasTruncatedEvidence = true
        requiresLabelReview = true
        uncertaintyReason = 'precautionaryStatement appears truncated.'
        completenessReasons.push(uncertaintyReason)
      }
    }

    const isPrecautionaryField = fieldName === 'precautionaryStatement'
    const segments = surface.normalized.split(/[.;\n]/)
    const hasPrecautionaryText = isPrecautionaryField || segments.some((seg) => MULTILINGUAL_PRECAUTIONARY_REGEX.test(seg))

    // Split direct contains segments vs precautionary segments cleanly across ALL fields
    let matchedAllergens: Constraint[] = []
    let mayContainAllergens: Constraint[] = []
    let matchedPhrases: string[] = []

    if (isPrecautionaryField) {
      const scan = scanSurfaceForConstraints(surface, constraints, false)
      mayContainAllergens = scan.matched
      matchedPhrases = scan.phrases
    } else if (hasPrecautionaryText) {
      const directPart = prepareNormalizedSurface(
        segments.filter((seg) => !MULTILINGUAL_PRECAUTIONARY_REGEX.test(seg)).join('. ')
      )
      const mayPart = prepareNormalizedSurface(
        segments.filter((seg) => MULTILINGUAL_PRECAUTIONARY_REGEX.test(seg)).join('. ')
      )
      const directScan = directPart.normalized ? scanSurfaceForConstraints(directPart, constraints, false) : { matched: [], phrases: [] }
      const mayScan = mayPart.normalized ? scanSurfaceForConstraints(mayPart, constraints, false) : { matched: [], phrases: [] }
      matchedAllergens = directScan.matched
      mayContainAllergens = mayScan.matched.filter((c) => !matchedAllergens.includes(c))
      matchedPhrases = [...new Set([...directScan.phrases, ...mayScan.phrases])]
    } else {
      const scan = scanSurfaceForConstraints(surface, constraints, false)
      matchedAllergens = scan.matched
      matchedPhrases = scan.phrases
    }

    for (const c of matchedAllergens) containsSet.add(c)
    for (const c of mayContainAllergens) mayContainSet.add(c)
    for (const p of matchedPhrases) phraseSet.add(p)

    const unresolvedLatin =
      matchedAllergens.length === 0 && mayContainAllergens.length === 0
        ? detectUnresolvedLatinOrLanguage(fieldName, text)
        : { unresolved: false, reason: null }

    let decision: FieldEvidenceAnalysis['decision'] = 'CLEAR_OR_NON_BLOCKING'
    if (matchedAllergens.length > 0) {
      decision = 'EXCLUDED_ALLERGEN'
    } else if (mayContainAllergens.length > 0) {
      decision = 'EXCLUDED_PRECAUTIONARY'
    } else if (scriptCheck.unsupported || unresolvedLatin.unresolved) {
      decision = 'REQUIRES_LANGUAGE_REVIEW'
      requiresLanguageReview = true
      if (!uncertaintyReason) {
        uncertaintyReason =
          unresolvedLatin.reason ||
          `${fieldName} uses partial-coverage or unverified script (${scriptCheck.detectedScript}); manual verification required.`
      }
    } else if (completeness === 'PLACEHOLDER' || completeness === 'TRUNCATED') {
      decision = 'REQUIRES_LABEL_REVIEW'
    }

    fields.push({
      fieldName,
      originalText: text,
      normalizedText: surface.normalized,
      source: sourceLabel,
      detectedScript: detectedScripts.join(', ') || 'Latin/Supported',
      detectedScripts,
      languageCoverage: scriptCheck.unsupported || unresolvedLatin.unresolved ? 'PARTIAL_COVERAGE' : 'FULL_COVERAGE',
      matchedAllergens,
      mayContainAllergens,
      matchedOriginalPhrases: matchedPhrases,
      completeness,
      uncertaintyReason,
      decision,
    })
  }

  // Raw vs translated field mismatch check (when raw has restricted allergens absent from translation,
  // or when translated text claims free-from / different formulation).
  const rawIngField = fields.find((f) => f.fieldName === 'ingredients')
  const transIngField = fields.find((f) => f.fieldName === 'translatedIngredients')
  if (rawIngField && transIngField) {
    for (const m of rawIngField.matchedAllergens) {
      if (!transIngField.matchedAllergens.includes(m)) {
        translationMismatchReasons.push(
          `Raw ingredients disclose "${m}" whereas translatedIngredients omits it.`
        )
      }
    }
    for (const m of transIngField.matchedAllergens) {
      if (!rawIngField.matchedAllergens.includes(m)) {
        translationMismatchReasons.push(
          `Translated ingredients mention "${m}" whereas raw ingredients do not.`
        )
      }
    }
  }

  if (input.labelComplete === false) {
    hasPlaceholderOrMissingEvidence = true
    requiresLabelReview = true
    completenessReasons.push('Product record is explicitly flagged labelComplete=false.')
  }

  return {
    kbVersion: ALLERGEN_KB_VERSION,
    fields,
    detectedScripts: [...allScripts],
    unsupportedScriptsDetected: [...unsupportedScripts],
    containsMatchedAllergens: [...containsSet],
    mayContainMatchedAllergens: [...mayContainSet],
    matchedOriginalPhrases: [...phraseSet],
    hasPlaceholderOrMissingEvidence,
    hasTruncatedEvidence,
    translationMismatchReasons,
    completenessReasons,
    requiresLanguageReview,
    requiresLabelReview,
  }
}
