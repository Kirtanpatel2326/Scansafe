export type CanonicalAllergenClass =
  | 'peanut'
  | 'tree_nut'
  | 'milk'
  | 'egg'
  | 'soy'
  | 'wheat'
  | 'gluten'
  | 'sesame'
  | 'crustacean'
  | 'fish'
  | 'mustard'
  | 'celery'
  | 'lupin'
  | 'mollusc'
  | 'sulphite';

export const SHARED_ALLERGEN_ALIASES: Record<CanonicalAllergenClass | 'jain' | 'swaminarayan' | 'halal' | 'vegan' | 'vegetarian' | 'eggless', string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'arachis', 'monkey nut', 'goober'],
  tree_nut: [
    'tree nut', 'tree nuts', 'tree-nut', 'tree-nuts',
    'almond', 'almonds', 'cashew', 'cashews', 'walnut', 'walnuts',
    'hazelnut', 'hazelnuts', 'pistachio', 'pistachios', 'pecan', 'pecans',
    'macadamia', 'macadamias', 'brazil nut', 'brazil nuts', 'pine nut', 'pine nuts',
    'chestnut', 'chestnuts', 'praline', 'marzipan',
  ],
  milk: [
    'milk', 'casein', 'caseinate', 'whey', 'butter', 'ghee', 'paneer',
    'cheese', 'yogurt', 'curd', 'cream', 'lactose', 'lactalbumin',
    'buttermilk', 'skim milk', 'milk solids', 'milk powder', 'dairy',
  ],
  egg: ['egg', 'eggs', 'albumin', 'ovalbumin', 'mayonnaise', 'meringue', 'lysozyme', 'egg white', 'egg yolk'],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'tofu', 'tempeh', 'edamame', 'soy lecithin', 'soya lecithin', 'textured vegetable protein', 'tvp'],
  wheat: ['wheat', 'maida', 'semolina', 'durum', 'atta', 'spelt', 'farina', 'couscous', 'bulgur', 'graham'],
  gluten: ['gluten', 'wheat', 'barley', 'rye', 'malt', 'triticale', 'spelt', 'oats', 'oat', 'brewer\'s yeast'],
  sesame: ['sesame', 'sesames', 'sesame seed', 'sesame seeds', 'tahini', 'til seeds', 'gingelly', 'sesamum'],
  crustacean: ['crustacean', 'crustaceans', 'shellfish', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish', 'krill'],
  fish: ['fish', 'fishes', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'tilapia', 'halibut', 'trout', 'surimi'],
  mustard: ['mustard', 'mustard seed', 'mustard powder', 'mustard oil', 'dijon'],
  celery: ['celery', 'celeriac', 'celery seed', 'celery salt'],
  lupin: ['lupin', 'lupine', 'lupin flour', 'lupin bean'],
  mollusc: ['mollusc', 'molluscs', 'mollusk', 'mollusks', 'clam', 'mussel', 'oyster', 'squid', 'octopus', 'scallop', 'calamari'],
  sulphite: ['sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulfur dioxide', 'sulphur dioxide', 'e220', 'e221', 'e222', 'e223', 'e224', 'e228'],
  jain: [
    'meat', 'chicken', 'beef', 'pork', 'lamb', 'mutton', 'fish', 'gelatin', 'lard', 'tallow', 'carmine', 'e120',
    'egg', 'eggs', 'onion', 'garlic', 'potato', 'carrot', 'radish', 'ginger', 'beetroot', 'sweet potato', 'tapioca', 'honey', 'yeast', 'mushroom', 'alcohol',
  ],
  swaminarayan: [
    'meat', 'chicken', 'beef', 'pork', 'lamb', 'mutton', 'fish', 'gelatin', 'lard', 'tallow', 'carmine', 'e120',
    'egg', 'eggs', 'onion', 'garlic', 'asafoetida', 'hing', 'masoor', 'alcohol', 'wine', 'rum', 'beer',
  ],
  halal: ['pork', 'bacon', 'ham', 'lard', 'porcine', 'gelatin', 'alcohol', 'ethanol', 'wine', 'rum', 'beer', 'whisky', 'carmine', 'e120', 'e441'],
  vegan: ['milk', 'casein', 'whey', 'butter', 'ghee', 'cheese', 'yogurt', 'cream', 'egg', 'eggs', 'honey', 'gelatin', 'meat', 'chicken', 'fish', 'pork', 'beef', 'lard', 'carmine', 'e120', 'shellac', 'e904'],
  vegetarian: ['meat', 'chicken', 'beef', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'shrimp', 'gelatin', 'lard', 'tallow', 'isinglass', 'carmine', 'e120', 'rennet'],
  eggless: ['egg', 'eggs', 'albumin', 'ovalbumin', 'mayonnaise', 'meringue', 'lysozyme', 'egg white', 'egg yolk'],
};

export interface AllergenEvidenceSeparation {
  confirmedIngredients: string[];
  precautionaryStatements: string[];
  certifiedFreeFromClaims: string[];
  unverifiedFreeFromClaims: string[];
}

function termIn(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
}

export function matchesIngredientToken(text: string, term: string): boolean {
  if (!termIn(text, term)) return false;
  const re = new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'ig');
  for (const match of text.matchAll(re)) {
    const idx = match.index ?? 0;
    const preceding = text.slice(Math.max(0, idx - 32), idx).toLowerCase();
    // Non-dairy plant/nut/fruit butters & plant milks guard
    if (
      term.toLowerCase() === 'butter' &&
      /(?:cocoa|cacao|shea|peanut|almond|cashew|hazelnut|walnut|pecan|pistachio|sunflower|sesame|pumpkin|soy|soya|coconut|apple|mango|kokum|illipe|sal|nut|seed|body)\s*$/i.test(preceding)
    ) {
      continue;
    }
    const isNegated = /(?:free from|no|without|does not contain|contains no|0%|zero)\s*$/.test(preceding);
    const isFreeSuffix = /-free\b/i.test(text.slice(idx, idx + match[0].length + 12));
    if (!isNegated && !isFreeSuffix) return true;
  }
  return false;
}

export function classifyAllergenStatements(
  allergensDeclared: string[],
  frontClaims: string[] = []
): AllergenEvidenceSeparation {
  const confirmedIngredients: string[] = [];
  const precautionaryStatements: string[] = [];
  const certifiedFreeFromClaims: string[] = [];
  const unverifiedFreeFromClaims: string[] = [];

  for (const raw of allergensDeclared) {
    const s = raw.trim();
    if (!s || /^no major allergens declared$/i.test(s)) continue;
    if (/(?:may contain(?:\s+traces)?|traces of|processed in a facility|manufactured in a facility|shared (?:manufacturing )?equipment|shared line)/i.test(s)) {
      precautionaryStatements.push(s);
    } else if (/certified\s+[a-z\s-]+-?free/i.test(s)) {
      certifiedFreeFromClaims.push(s);
    } else if (/^contains\b|:/i.test(s) || s.length > 0) {
      confirmedIngredients.push(s);
    }
  }

  for (const c of frontClaims) {
    const s = c.trim();
    if (!s) continue;
    if (/certified\s+[a-z\s-]+-?free|fssai|fssai certified|jaivik/i.test(s)) {
      certifiedFreeFromClaims.push(s);
    } else if (/(?:free from|contains no|\b[a-z]+-free\b|without\s)/i.test(s)) {
      unverifiedFreeFromClaims.push(s);
    }
  }

  return {
    confirmedIngredients,
    precautionaryStatements,
    certifiedFreeFromClaims,
    unverifiedFreeFromClaims,
  };
}
