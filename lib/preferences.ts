import { z } from "zod";
import {
  COMPILED_ALLERGEN_MATCHERS,
  matchCompiledAllergenOnSurface,
  matchGermanCompoundOnSurface,
  prepareNormalizedSurface,
} from "./guardian-agent/multilingual-allergens";
import { AMBIGUOUS_DISCLOSURE_PATTERNS } from "./guardian-agent/orchestrator/verifier";
import type { Constraint } from "./guardian-agent/orchestrator/types";

const PREFERENCE_TO_CONSTRAINTS: Record<string, Constraint[]> = {
  "dairy-free": ["milk"],
  "gluten-free": ["gluten"],
  "nut-free": ["peanut", "tree_nut"],
  "soy-free": ["soy"],
  "egg-free": ["egg"],
  "fish-free": ["fish", "crustacean", "mollusc"],
  jain: ["jain"],
  swaminarayan: ["swaminarayan"],
  halal: ["halal"],
};

export interface PreferenceDefinition {
  id: string;
  label: string;
  category: "allergen" | "diet" | "health_condition" | "lifestyle";
  description: string;
  aliases: string[];
  searchTerms: string[];
  exclusions: string[];
  declaredAllergenTriggers: string[];
  precautionaryTriggers: string[];
  disclaimer?: string;
}

export const CANONICAL_PREFERENCES: PreferenceDefinition[] = [
  {
    id: "gluten-free",
    label: "Gluten-Free",
    category: "allergen",
    description: "Strict exclusion of wheat, barley, rye, spelt, and other gluten-containing cereals.",
    aliases: ["gluten-free", "gluten free", "celiac", "coeliac", "allergy-wheat", "wheat-free", "wheat free", "no-gluten"],
    searchTerms: [
      "wheat", "barley", "rye", "spelt", "kamut", "triticale", "semolina", 
      "durum", "maida", "atta", "farina", "graham", "malt extract", "malt syrup", 
      "vital wheat gluten", "wheat flour", "wheat bran", "wheat germ", "wheat starch",
      "barley malt", "brewer's yeast", "malt vinegar"
    ],
    exclusions: [
      "rice flour", "brown rice flour", "white rice flour", "almond flour", 
      "coconut flour", "tapioca flour", "tapioca starch", "corn flour", 
      "corn starch", "cornstarch", "besan", "gram flour", "potato starch", 
      "potato flour", "buckwheat", "chickpea flour", "oat flour (certified gluten-free)", 
      "gluten-free oat", "gluten-free oats", "sorghum", "millet", "quinoa", "tapioca"
    ],
    declaredAllergenTriggers: ["gluten", "wheat", "barley", "rye", "spelt"],
    precautionaryTriggers: ["wheat", "gluten", "barley", "rye"],
    disclaimer: "Individuals with Celiac disease should verify dedicated certified gluten-free facility labeling."
  },
  {
    id: "dairy-free",
    label: "Dairy-Free / Milk Allergy",
    category: "allergen",
    description: "Complete exclusion of mammalian dairy proteins (casein, whey) and milk fats.",
    aliases: ["dairy-free", "dairy free", "allergy-milk", "milk-free", "milk free", "no-dairy", "casein-free", "whey-free"],
    searchTerms: [
      "butter", "dairy butter", "salted butter", "unsalted butter", "butter fat", "butterfat", "butter oil",
      "milk", "cow milk", "buffalo milk", "milk solids", "skimmed milk powder", "whole milk powder",
      "milk powder", "ghee", "clarified butter", "cream", "cheese", "paneer", "curd", "yogurt",
      "whey", "whey protein", "casein", "sodium caseinate", "calcium caseinate", "lactose", 
      "condensed milk", "milk fat", "buttermilk", "heavy cream", "sour cream", "anhydrous milk fat"
    ],
    exclusions: [
      "cocoa butter", "cacao butter", "peanut butter", "almond butter", 
      "sunflower butter", "shea butter", "apple butter", "fruit butter", 
      "mango butter", "kokum butter", "coconut butter", "cashew butter",
      "soy butter", "seed butter", "coconut milk", "almond milk", "soy milk", "oat milk"
    ],
    declaredAllergenTriggers: ["milk", "dairy", "butter", "cheese", "whey", "casein", "lactose"],
    precautionaryTriggers: ["milk", "dairy"]
  },
  {
    id: "lactose-free",
    label: "Lactose-Intolerant",
    category: "health_condition",
    description: "Exclusion of high-lactose dairy ingredients while permitting lactase-treated/lactose-free declared dairy.",
    aliases: ["lactose-free", "lactose free", "lactose-intolerance", "lactose intolerance", "low-lactose"],
    searchTerms: [
      "milk", "cow milk", "buffalo milk", "milk solids", "milk powder", "cream", "curd", "yogurt",
      "whey", "whey powder", "lactose", "condensed milk", "buttermilk", "fresh cheese", "ricotta"
    ],
    exclusions: [
      "lactose-free milk", "lactose free milk", "lactase enzyme", "ghee", "clarified butter",
      "hard cheese", "parmesan", "aged cheddar", "cocoa butter", "coconut milk", "almond milk", "soy milk"
    ],
    declaredAllergenTriggers: ["lactose"],
    precautionaryTriggers: ["milk", "lactose"],
    disclaimer: "Lactose tolerance thresholds vary. Hard aged cheeses and ghee contain only trace lactose."
  },
  {
    id: "nut-free",
    label: "Nut-Free (Peanuts & Tree Nuts)",
    category: "allergen",
    description: "Strict exclusion of peanuts and all botanical tree nuts.",
    aliases: ["nut-free", "nut free", "allergy-peanut", "allergy-tree-nut", "peanut-free", "tree-nut-free", "allergy-nut"],
    searchTerms: [
      "peanut", "peanuts", "groundnut", "groundnuts", "peanut oil", "peanut butter", "peanut flour",
      "almond", "almonds", "walnut", "walnuts", "cashew", "cashews", "hazelnut", "hazelnuts", 
      "pecan", "pecans", "pistachio", "pistachios", "macadamia", "brazil nut", "pine nut", "pine nuts",
      "chestnut", "chestnuts", "praline", "marzipan", "nougat", "cashew nut", "almond paste"
    ],
    exclusions: [
      "sunflower seed", "chia seed", "flax seed", "flaxseed", "pumpkin seed", 
      "sesame seed", "sesame", "tahini", "poppy seed", "hemp seed", "watermelon seed",
      "nutmeg", "coconut", "coconut oil", "coconut milk", "coconut water", "butternut squash"
    ],
    declaredAllergenTriggers: ["peanut", "peanuts", "tree nut", "tree nuts", "almond", "cashew", "walnut", "hazelnut", "pistachio", "pecan"],
    precautionaryTriggers: ["peanut", "tree nut", "almond", "cashew", "walnut", "hazelnut", "nut"]
  },
  {
    id: "soy-free",
    label: "Soy-Free",
    category: "allergen",
    description: "Exclusion of soybeans and all soy-derived proteins, flours, and isolates.",
    aliases: ["soy-free", "soy free", "allergy-soy", "soya-free", "soya free", "no-soy"],
    searchTerms: [
      "soy", "soya", "soybean", "soybeans", "soy protein", "soy protein isolate", "soy protein concentrate",
      "soy flour", "soy milk", "tofu", "tempeh", "edamame", "soy sauce", "tamari", "miso", "natto",
      "soy lecithin", "soya lecithin", "hydrolyzed soy protein", "textured vegetable protein"
    ],
    exclusions: [
      "soybean oil (highly refined)", "soybean oil"
    ],
    declaredAllergenTriggers: ["soy", "soya", "soybean"],
    precautionaryTriggers: ["soy", "soya"]
  },
  {
    id: "egg-free",
    label: "Egg-Free",
    category: "allergen",
    description: "Exclusion of poultry eggs and egg-derived proteins.",
    aliases: ["egg-free", "egg free", "allergy-egg", "no-egg"],
    searchTerms: [
      "egg", "eggs", "egg white", "egg yolk", "whole egg", "egg powder", "dried egg",
      "albumen", "ovalbumin", "ovomucoid", "lysozyme", "mayonnaise", "meringue", "globulin"
    ],
    exclusions: [
      "eggplant", "egg plant"
    ],
    declaredAllergenTriggers: ["egg", "eggs", "albumen"],
    precautionaryTriggers: ["egg", "eggs"]
  },
  {
    id: "fish-free",
    label: "Fish & Shellfish-Free",
    category: "allergen",
    description: "Exclusion of finfish, crustaceans, and mollusks.",
    aliases: ["fish-free", "fish free", "allergy-fish", "allergy-shellfish", "shellfish-free", "seafood-free"],
    searchTerms: [
      "fish", "salmon", "tuna", "cod", "anchovy", "anchovies", "sardine", "sardines", "mackerel", "trout",
      "fish sauce", "fish oil", "isinglass", "gelatin (fish)", "shrimp", "shrimps", "prawn", "prawns", 
      "crab", "crabs", "lobster", "lobsters", "crayfish", "clam", "clams", "mussel", "mussels", 
      "oyster", "oysters", "scallop", "scallops", "squid", "calamari", "octopus"
    ],
    exclusions: [],
    declaredAllergenTriggers: ["fish", "crustacean", "crustaceans", "shellfish", "mollusc", "molluscs"],
    precautionaryTriggers: ["fish", "crustacean", "shellfish"]
  },
  {
    id: "sesame-free",
    label: "Sesame-Free",
    category: "allergen",
    description: "Exclusion of sesame seeds, sesame oil, and sesame pastes.",
    aliases: ["sesame-free", "sesame free", "allergy-sesame", "no-sesame"],
    searchTerms: [
      "sesame", "sesame seed", "sesame seeds", "sesame oil", "tahini", "tahina", "gingelly", "til", "til oil", "benne"
    ],
    exclusions: [],
    declaredAllergenTriggers: ["sesame"],
    precautionaryTriggers: ["sesame"]
  },
  {
    id: "vegan",
    label: "Vegan",
    category: "diet",
    description: "Strict plant-based diet excluding all animal flesh, dairy, eggs, honey, and insect/animal byproducts.",
    aliases: ["vegan", "100% plant-based", "plant-based"],
    searchTerms: [
      "meat", "beef", "chicken", "pork", "lamb", "mutton", "fish", "gelatin", "lard", "tallow", 
      "carmine", "cochineal", "rennet", "animal rennet", "shellac", "confectioner's glaze", "beeswax", 
      "honey", "egg", "egg yolk", "egg white", "butter", "milk", "ghee", "cream", "cheese", "paneer", 
      "curd", "yogurt", "whey", "casein", "sodium caseinate", "vitamin d3 (cholecalciferol from lanolin)"
    ],
    exclusions: [
      "cocoa butter", "peanut butter", "coconut milk", "almond milk", "soy milk", "pectin", "agar", "carrageenan"
    ],
    declaredAllergenTriggers: ["milk", "dairy", "egg", "fish", "crustacean", "gelatin"],
    precautionaryTriggers: ["milk", "egg", "fish", "crustacean"]
  },
  {
    id: "vegetarian",
    label: "Vegetarian",
    category: "diet",
    description: "Lacto-vegetarian diet excluding meat, poultry, seafood, gelatin, and slaughterhouse byproducts.",
    aliases: ["vegetarian", "veg"],
    searchTerms: [
      "meat", "beef", "chicken", "pork", "lamb", "mutton", "fish", "salmon", "tuna", "prawn", "crab",
      "gelatin", "lard", "tallow", "carmine", "cochineal", "animal rennet"
    ],
    exclusions: [
      "milk", "butter", "cheese", "curd", "paneer", "ghee", "cream", "whey", "honey"
    ],
    declaredAllergenTriggers: ["fish", "crustacean"],
    precautionaryTriggers: ["fish", "crustacean"]
  },
  {
    id: "jain",
    label: "Jain Diet",
    category: "diet",
    description: "Strict Jain dietary observance excluding all meat, fish, eggs, gelatin, non-veg additives, onion, garlic, underground root vegetables (kandmul), honey, mushrooms, yeast, and alcohol.",
    aliases: ["jain", "jain diet", "jainism"],
    searchTerms: [
      "meat", "meats", "beef", "chicken", "pork", "lamb", "mutton", "fish", "prawn", "prawns", "shrimp", "crab", "crabs", "seafood",
      "gelatin", "lard", "tallow", "suet", "carmine", "cochineal", "e120", "ins 120", "e631", "ins 631", "e627", "ins 627",
      "animal rennet", "isinglass", "shellac", "e904", "egg", "eggs", "egg white", "egg yolk", "albumin", "albumen", "lysozyme",
      "alcohol", "ethanol", "ethyl alcohol", "wine", "rum", "beer", "whisky", "brandy",
      "onion", "onion powder", "dehydrated onion", "onion flakes", "onion extract", "fried onion",
      "garlic", "garlic powder", "dehydrated garlic", "garlic flakes", "garlic extract", "minced garlic",
      "shallot", "shallots", "leek", "leeks", "chive", "chives", "scallion", "scallions", "spring onion", "green onion", "allium",
      "potato", "potatoes", "potato starch", "potato flour", "potato solids", "potato flakes", "dehydrated potato",
      "carrot", "carrots", "radish", "mooli", "ginger", "ginger powder", "ginger extract",
      "beetroot", "beet", "turnip", "sweet potato", "tapioca", "cassava", "yam", "yams", "arrowroot", "colocasia", "taro", "arbi", "lotus stem",
      "honey", "mushroom", "mushrooms", "yeast", "yeast extract", "vinegar", "figs"
    ],
    exclusions: [
      "milk", "ghee", "butter", "cheese", "paneer", "curd", "yogurt", "whey", "cream", "buttermilk",
      "eggplant", "egg plant", "brinjal", "aubergine"
    ],
    declaredAllergenTriggers: ["fish", "egg", "crustacean", "shellfish"],
    precautionaryTriggers: ["fish", "egg", "crustacean", "shellfish"],
    disclaimer: "Strict Jain screening flags onion, garlic, root/underground vegetables (potato, carrot, ginger, radish, beetroot, yam, tapioca), honey, mushrooms, yeast, vinegar, eggs, animal-derived additives, and alcohol. Swaminarayan permits non-allium root vegetables such as potato and carrot."
  },
  {
    id: "swaminarayan",
    label: "Swaminarayan Diet",
    category: "diet",
    description: "Swaminarayan dietary observance (Shikshapatri): excludes onion, garlic, asafoetida (hing), meat, poultry, seafood, eggs, gelatin, non-veg additives, and alcohol. Root vegetables like potato, carrot, ginger, and beetroot are allowed.",
    aliases: ["swaminarayan", "swaminarayan diet", "baps", "shikshapatri", "no onion no garlic", "sattvic"],
    searchTerms: [
      "meat", "meats", "beef", "chicken", "pork", "lamb", "mutton", "fish", "prawn", "prawns", "shrimp", "crab", "crabs", "seafood",
      "gelatin", "lard", "tallow", "suet", "carmine", "cochineal", "e120", "ins 120", "e631", "ins 631", "e627", "ins 627",
      "animal rennet", "isinglass", "shellac", "e904", "egg", "eggs", "egg white", "egg yolk", "albumin", "albumen", "lysozyme",
      "alcohol", "ethanol", "ethyl alcohol", "wine", "rum", "beer", "whisky", "brandy",
      "onion", "onion powder", "dehydrated onion", "onion flakes", "onion extract", "fried onion",
      "garlic", "garlic powder", "dehydrated garlic", "garlic flakes", "garlic extract", "minced garlic",
      "shallot", "shallots", "leek", "leeks", "chive", "chives", "scallion", "scallions", "spring onion", "green onion", "allium",
      "hing", "asafoetida", "asafetida", "masoor", "red lentil"
    ],
    exclusions: [
      "milk", "ghee", "butter", "cheese", "paneer", "curd", "yogurt", "whey", "cream", "buttermilk",
      "potato", "potatoes", "potato starch", "potato flour", "potato solids", "potato flakes",
      "carrot", "carrots", "radish", "ginger", "beetroot", "beet", "sweet potato", "yam", "yams", "tapioca", "turmeric",
      "eggplant", "egg plant", "brinjal", "aubergine"
    ],
    declaredAllergenTriggers: ["fish", "egg", "crustacean", "shellfish"],
    precautionaryTriggers: ["fish", "egg", "crustacean", "shellfish"],
    disclaimer: "Swaminarayan screening excludes onion, garlic, asafoetida (hing), animal-derived ingredients, eggs, and alcohol while allowing non-allium roots like potato, carrot, ginger, and beetroot (unlike strict Jain diets)."
  },
  {
    id: "diabetic",
    label: "Diabetic / Low-Sugar",
    category: "health_condition",
    description: "Screens for high added sugars, refined liquid syrups, and high-glycemic sweeteners.",
    aliases: ["diabetic", "diabetes", "low-sugar", "low sugar", "sugar-free", "sugar conscious"],
    searchTerms: [
      "sugar", "cane sugar", "high fructose corn syrup", "corn syrup", "glucose syrup", 
      "maltodextrin", "dextrose", "sucrose", "invert sugar syrup", "fructose syrup", "liquid glucose",
      "golden syrup", "corn syrup solids"
    ],
    exclusions: [
      "sugar alcohol", "erythritol", "stevia", "monk fruit", "sucralose"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Consult your endocrinologist for personalized glycemic load and carbohydrate counting targets."
  },
  {
    id: "hypertension",
    label: "Hypertension / Low-Sodium",
    category: "health_condition",
    description: "Screens for high sodium density, added table salt, monosodium glutamate (MSG), and sodium preservatives.",
    aliases: ["hypertension", "low-sodium", "low sodium", "salt-conscious", "high-blood-pressure"],
    searchTerms: [
      "salt", "sodium chloride", "monosodium glutamate", "msg", "sodium benzoate", "sodium nitrate", 
      "sodium nitrite", "baking soda", "disodium phosphate", "sodium bicarbonate"
    ],
    exclusions: [
      "potassium chloride", "salt substitute"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Low-sodium screening flags items exceeding sodium density thresholds."
  },
  {
    id: "cardiovascular",
    label: "Heart-Conscious / Cardiovascular",
    category: "health_condition",
    description: "Screens for industrial trans fatty acids, partially hydrogenated vegetable oils, interesterified fats, and excessive saturated fat.",
    aliases: ["cardiovascular", "heart-conscious", "heart health", "cardio", "heart-healthy"],
    searchTerms: [
      "partially hydrogenated", "hydrogenated vegetable oil", "hydrogenated palm oil", 
      "hydrogenated fat", "vanaspati", "margarine", "shortening", "interesterified fat"
    ],
    exclusions: [
      "olive oil", "extra virgin olive oil", "mustard oil", "sunflower oil", "avocado oil"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Heart-conscious screening highlights industrial trans fats and atherogenic hydrogenated matrices."
  },
  {
    id: "pregnancy",
    label: "Pregnancy-Safe Screening",
    category: "lifestyle",
    description: "Screens for high-risk ingredients during pregnancy: unpasteurized dairy/juices, raw cured meats, high-mercury predatory fish, saccharin, excessive synthetic stimulants.",
    aliases: ["pregnancy", "pregnancy-safe", "pregnant", "prenatal"],
    searchTerms: [
      "unpasteurized", "raw milk", "raw cheese", "swordfish", "shark", "king mackerel", "tilefish",
      "saccharin", "taurine", "caffeine anhydrous", "alcohol", "ethyl alcohol", "raw sprout"
    ],
    exclusions: [
      "pasteurized milk", "pasteurized cheese"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Pregnancy-safe screening flags specific high-risk food hazards. It is an educational tool and does not replace clinical prenatal care."
  },
  {
    id: "pcod-pcos",
    label: "PCOD / PCOS Hormonal Care",
    category: "health_condition",
    description: "Screens for high-insulin spike sugars, inflammatory refined seed oils, and endocrine-disrupting additives.",
    aliases: ["pcod", "pcos", "pcod-pcos", "polycystic", "hormone-friendly", "fcs"],
    searchTerms: [
      "maltodextrin", "high fructose corn syrup", "corn syrup", "liquid glucose", "dextrose", 
      "invert sugar", "palm oil", "palmolein", "hydrogenated fat", "vanaspati", 
      "cottonseed oil", "soybean oil", "sucralose", "aspartame"
    ],
    exclusions: [
      "stevia", "monk fruit", "dates", "olive oil", "avocado oil", "coconut oil", "ghee"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "PCOD/PCOS screening highlights high-glycemic and inflammatory matrices. Consult your reproductive endocrinologist."
  },
  {
    id: "kids-safe",
    label: "Kids & Toddler Clean Screen",
    category: "health_condition",
    description: "Zero tolerance for synthetic food dyes (Southampton six), artificial intense sweeteners, and petroleum antioxidants (TBHQ, BHA).",
    aliases: ["kids-safe", "kid-safe", "children", "toddler", "baby-safe", "child-safe"],
    searchTerms: [
      "tartrazine", "sunset yellow", "allura red", "quinoline yellow", "carmoisine", "ponceau 4r", 
      "brilliant blue", "red 40", "yellow 5", "yellow 6", "blue 1", "aspartame", "sucralose", 
      "acesulfame potassium", "acesulfame k", "saccharin", "tbhq", "bha", "bht", "caffeine", "taurine"
    ],
    exclusions: [
      "beetroot juice", "paprika extract", "curcumin", "chlorophyll", "spirulina extract", "annatto"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Flags synthetic chemical additives and intense artificial sweeteners restricted in pediatric settings."
  },
  {
    id: "renal-kidney",
    label: "Renal / Kidney-Conscious",
    category: "health_condition",
    description: "Screens for highly absorbable inorganic phosphate additives and added potassium salts.",
    aliases: ["renal", "kidney", "renal-kidney", "low-phosphorus", "low-potassium"],
    searchTerms: [
      "phosphoric acid", "disodium phosphate", "trisodium phosphate", "sodium tripolyphosphate", 
      "monosodium phosphate", "dipotassium phosphate", "potassium chloride", "potassium sorbate", 
      "sodium hexametaphosphate", "pyrophosphate"
    ],
    exclusions: [
      "calcium carbonate", "salt", "sodium chloride"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "Renal screening flags inorganic added phosphorus and potassium salts. Consult your nephrologist for individual laboratory stage targets."
  },
  {
    id: "fssai-fcs",
    label: "FSSAI & Food Chemical Safety (FCS)",
    category: "health_condition",
    description: "Screens for banned additives, unapproved food contact substances (FCS), trans-fats > 2%, potassium bromate, and industrial bleaching agents under FSSAI regulations.",
    aliases: ["fssai", "fcs", "fssai-fcs", "food-safety", "fcs-profile", "food-categorization"],
    searchTerms: [
      "potassium bromate", "potassium iodate", "partially hydrogenated", "vanaspati", "dalda", 
      "rhodamine b", "metanil yellow", "malachite green", "formalin", "borax", "mineral oil", 
      "calcium carbide", "brominated vegetable oil", "bvo", "stephania", "argemone"
    ],
    exclusions: [
      "cold pressed", "wood pressed", "pure ghee"
    ],
    declaredAllergenTriggers: [],
    precautionaryTriggers: [],
    disclaimer: "FSSAI & Food Chemical Safety (FCS) profile flags toxic, banned, or strictly restricted substances under Indian food regulatory schedules."
  }
];

export const DietaryAlertStateSchema = z.enum(["declared", "cross_contact", "potential_match", "insufficient_info"]);
export type DietaryAlertState = z.infer<typeof DietaryAlertStateSchema>;

export const DietaryAlertSchema = z.object({
  preference_id: z.string(),
  preference_label: z.string(),
  state: DietaryAlertStateSchema,
  title: z.string(),
  explanation: z.string(),
  source_label_text: z.string().optional()
});
export type DietaryAlert = z.infer<typeof DietaryAlertSchema>;

export const DietaryCompatibilitySchema = z.object({
  is_compatible: z.boolean(),
  status: z.enum(["compatible", "incompatible", "precautionary_warning", "insufficient_data", "unsupported_preference"]).default("compatible"),
  matched_preferences: z.array(z.string()),
  violations: z.array(
    z.object({
      preference: z.string(),
      ingredient: z.string(),
      reason: z.string(),
    })
  ),
  allergen_warnings: z.array(z.string()),
  dietary_alerts: z.array(DietaryAlertSchema).optional(),
  medical_disclaimer: z.string().optional(),
  unsupported_preferences: z.array(z.string()).optional(),
  disclaimers: z.array(z.string()).optional()
});

export type DietaryCompatibility = z.infer<typeof DietaryCompatibilitySchema>;

/**
 * Splits a compound ingredient string into discrete clauses/tokens.
 * Correctly handles commas, semicolons, conjunctions ("and", "&", "with", "plus"),
 * and parenthetical nested sub-ingredient clauses.
 */
export function splitCompoundIngredients(rawName: string): string[] {
  if (!rawName || typeof rawName !== "string") return [];

  const tokens: string[] = [];
  const cleaned = rawName.trim();
  
  // Split on primary delimiters: commas, semicolons, brackets, parentheses
  const firstPass = cleaned
    .split(/[,;()\[\]]/)
    .map(t => t.trim())
    .filter(t => t.length > 0);

  // Split on conjunctions like ' and ', ' & ', ' with ', ' plus '
  for (const chunk of firstPass) {
    const subChunks = chunk
      .split(/\s+(?:and|&|with|plus|\+)\s+/i)
      .map(s => s.trim())
      .filter(s => s.length > 0);

    for (const sub of subChunks) {
      if (!tokens.includes(sub)) {
        tokens.push(sub);
      }
    }
  }

  return tokens.length > 0 ? tokens : [cleaned];
}

/**
 * Resolves a user preference string to its canonical definition.
 */
export function resolvePreference(prefInput: string): PreferenceDefinition | null {
  if (!prefInput) return null;
  const normalized = prefInput.toLowerCase().trim();

  for (const def of CANONICAL_PREFERENCES) {
    if (def.id === normalized || def.aliases.some(a => a.toLowerCase() === normalized || normalized.includes(a.toLowerCase()))) {
      return def;
    }
  }
  return null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Evaluates dietary compatibility with high-precision tokenized compound analysis.
 * Pure, deterministic, and non-mutating.
 */
export function evaluateDietaryCompatibility(
  ingredients: Array<{ name: string; status?: string; reason?: string }>,
  declaredAllergens: string[],
  userPreferences: string[],
  nutritionFacts?: any,
  additives?: Array<{ name: string; code?: string | null; description?: string }>
): DietaryCompatibility {
  if (!userPreferences || userPreferences.length === 0) {
    return {
      is_compatible: true,
      status: "compatible",
      matched_preferences: [],
      violations: [],
      allergen_warnings: [],
      disclaimers: []
    };
  }

  const violations: Array<{ preference: string; ingredient: string; reason: string }> = [];
  const allergenWarnings: string[] = [];
  const unsupportedPreferences: string[] = [];
  const disclaimers: string[] = [];
  const activeDefs: PreferenceDefinition[] = [];
  const dietaryAlerts: DietaryAlert[] = [];

  const medicalDisclaimer = "ScanSafe dietary alerts are for informational shopping assistance only and do not constitute clinical or medical advice. Always inspect physical packaging prior to consumption, especially for severe allergies.";

  // Step 1: Resolve all requested preferences against registry
  for (const p of userPreferences) {
    const def = resolvePreference(p);
    if (def) {
      if (!activeDefs.some(d => d.id === def.id)) {
        activeDefs.push(def);
        if (def.disclaimer) disclaimers.push(def.disclaimer);
      }
    } else {
      unsupportedPreferences.push(p);
    }
  }

  // If user provided unsupported preferences, flag warning
  if (unsupportedPreferences.length > 0) {
    const unsuppWarn = `Dietary preference '${unsupportedPreferences.join(", ")}' is not in the verified allergen registry and cannot be safely verified.`;
    if (!allergenWarnings.includes(unsuppWarn)) {
      allergenWarnings.push(unsuppWarn);
    }
    for (const unsupp of unsupportedPreferences) {
      dietaryAlerts.push({
        preference_id: unsupp.toLowerCase().replace(/\s+/g, '-'),
        preference_label: unsupp,
        state: "insufficient_info",
        title: "Unsupported Dietary Preference",
        explanation: `Preference '${unsupp}' is not in the verified allergen registry. Packaging cannot be safely verified.`,
        source_label_text: unsupp
      });
    }
    if (!disclaimers.includes("Please verify packaging directly for custom or unverified dietary restrictions.")) {
      disclaimers.push("Please verify packaging directly for custom or unverified dietary restrictions.");
    }
  }

  // Combine explicit ingredients + any additives not already named in ingredients
  const combinedItems: Array<{ name: string; status?: string; reason?: string }> = [
    ...(Array.isArray(ingredients) ? ingredients : [])
  ];
  if (Array.isArray(additives)) {
    for (const add of additives) {
      const label = [add.name, add.code].filter(Boolean).join(" ").trim();
      if (label && !combinedItems.some(i => i.name.toLowerCase() === label.toLowerCase() || (add.name && i.name.toLowerCase() === add.name.toLowerCase()))) {
        combinedItems.push({ name: label });
      }
    }
  }

  // Step 2: Check for completely empty packaging evidence
  const hasIngredients = combinedItems.length > 0;
  const hasDeclaredAllergens = declaredAllergens && declaredAllergens.length > 0;

  if (!hasIngredients && !hasDeclaredAllergens) {
    for (const def of activeDefs) {
      dietaryAlerts.push({
        preference_id: def.id,
        preference_label: def.label,
        state: "insufficient_info",
        title: "Insufficient Label Evidence",
        explanation: `Packaging lacks readable ingredient panel or declared allergen statements to verify ${def.label}.`,
        source_label_text: "Missing/Unreadable label evidence"
      });
    }

    return {
      is_compatible: false,
      status: unsupportedPreferences.length > 0 && activeDefs.length === 0 ? "unsupported_preference" : "insufficient_data",
      matched_preferences: userPreferences,
      violations: [],
      allergen_warnings: ["Insufficient ingredient or allergen data on packaging to verify dietary compatibility."],
      dietary_alerts: dietaryAlerts,
      medical_disclaimer: medicalDisclaimer,
      unsupported_preferences: unsupportedPreferences.length > 0 ? unsupportedPreferences : undefined,
      disclaimers: disclaimers.length > 0 ? disclaimers : undefined
    };
  }

  // Step 3: Evaluate Discrete Ingredient & Additive Tokens
  if (hasIngredients) {
    for (const ing of combinedItems) {
      const rawName = ing.name;
      const tokens = splitCompoundIngredients(rawName);

      for (const def of activeDefs) {
        for (const token of tokens) {
          const tokenLower = token.toLowerCase().trim();

          // Check if this token matches search terms
          for (const term of def.searchTerms) {
            const termLower = term.toLowerCase().trim();
            const regex = new RegExp(`\\b${escapeRegex(termLower)}\\b`, "i");
            const matchesTerm =
              termLower.length <= 4
                ? regex.test(tokenLower)
                : regex.test(tokenLower) || tokenLower.includes(termLower);

            if (matchesTerm) {
              // Check if this specific token is explicitly and legitimately excluded
              // Guard: exclusions (e.g. "pasteurized milk") CANNOT suppress negation/hazard prefixes (e.g. "unpasteurized", "non-pasteurized", "raw")
              let isExcluded = def.exclusions.some(ex => {
                const exLower = ex.toLowerCase().trim();
                
                // If token contains unpasteurized/raw hazard, exclusion for pasteurized does not apply
                if (/\b(?:un|non[- ]|raw[- ])/i.test(tokenLower)) {
                  return false;
                }
                
                const exRegex = new RegExp(`\\b${escapeRegex(exLower)}\\b`, "i");
                return exRegex.test(tokenLower) || tokenLower === exLower;
              });

              // Special qualification check for lactose-free: ingredients explicitly modified by "lactose-free" or "lactase"
              if (!isExcluded && def.id === "lactose-free") {
                if (/\blactose[- ]free\b/i.test(tokenLower) || /\blactase\b/i.test(tokenLower)) {
                  isExcluded = true;
                }
              }

              if (!isExcluded) {
                violations.push({
                  preference: def.label,
                  ingredient: rawName,
                  reason: `${token} contains ${term} (${def.label}).`
                });

                dietaryAlerts.push({
                  preference_id: def.id,
                  preference_label: def.label,
                  state: "potential_match",
                  title: "Potential Match Requiring Review",
                  explanation: `Ingredient "${rawName}" contains "${token}" matching ${def.label} criteria.`,
                  source_label_text: token
                });
                break; // avoid duplicate violations for same token & def
              }
            }
          }

          // Canonical multilingual & concatenated/OCR-collapsed bridge (catches lapte praf, MILKPOWDER, m i l k, mılk, soyprotein, etc.)
          const mappedConstraints = PREFERENCE_TO_CONSTRAINTS[def.id];
          if (
            mappedConstraints &&
            !violations.some(
              (v) => v.preference === def.label && v.ingredient === rawName
            )
          ) {
            const surf = prepareNormalizedSurface(token);
            let multiHit: string | null = null;
            for (const c of mappedConstraints) {
              const matchers = COMPILED_ALLERGEN_MATCHERS[c] || [];
              for (const m of matchers) {
                if (matchCompiledAllergenOnSurface(surf, m, c, false)) {
                  multiHit = m.alias;
                  break;
                }
              }
              if (!multiHit) {
                multiHit = matchGermanCompoundOnSurface(surf, c);
              }
              if (multiHit) break;
            }
            if (multiHit) {
              violations.push({
                preference: def.label,
                ingredient: rawName,
                reason: `${token} contains ${multiHit} (${def.label}).`,
              });
              dietaryAlerts.push({
                preference_id: def.id,
                preference_label: def.label,
                state: "potential_match",
                title: "Potential Match Requiring Review",
                explanation: `Ingredient "${rawName}" matches "${multiHit}" (${def.label}).`,
                source_label_text: token,
              });
            } else {
              const ambHit = AMBIGUOUS_DISCLOSURE_PATTERNS.find(
                (amb) =>
                  amb.affects.some((c) => mappedConstraints.includes(c)) &&
                  (amb.pattern.test(surf.normalized) || amb.pattern.test(surf.collapsedFolded))
              );
              if (ambHit) {
                violations.push({
                  preference: def.label,
                  ingredient: rawName,
                  reason: `${token}: ${ambHit.label} — ${ambHit.reason}`,
                });
                dietaryAlerts.push({
                  preference_id: def.id,
                  preference_label: def.label,
                  state: "potential_match",
                  title: "Ambiguous Ingredient Requiring Review",
                  explanation: `${ambHit.label}: ${ambHit.reason}`,
                  source_label_text: token,
                });
              }
            }
          }
        }
      }
    }
  }

  // Step 4: Evaluate Declared & Precautionary Allergen Statements
  let hasPrecautionary = false;
  if (hasDeclaredAllergens) {
    for (const decl of declaredAllergens) {
      const declLower = decl.toLowerCase();
      const isPrecautionary = 
        declLower.includes("may contain") || 
        declLower.includes("facility") || 
        declLower.includes("trace") ||
        declLower.includes("equipment") ||
        declLower.includes("shared");

      for (const def of activeDefs) {
        const matchesDeclared = def.declaredAllergenTriggers.some(t => {
          const reg = new RegExp(`\\b${escapeRegex(t.toLowerCase())}\\b`, "i");
          return reg.test(declLower);
        });

        if (matchesDeclared) {
          const warnText = isPrecautionary ? `Precautionary: ${decl}` : `Declared Allergen: ${decl}`;
          if (!allergenWarnings.includes(warnText)) {
            allergenWarnings.push(warnText);
          }
          if (isPrecautionary) hasPrecautionary = true;

          const existingIdx = dietaryAlerts.findIndex(a => a.preference_id === def.id);
          const newAlert: DietaryAlert = {
            preference_id: def.id,
            preference_label: def.label,
            state: isPrecautionary ? "cross_contact" : "declared",
            title: isPrecautionary ? "Cross-Contact / 'May Contain' Advisory" : "Allergen Explicitly Declared",
            explanation: isPrecautionary
              ? `Packaging lists precautionary advisory: "${decl}"`
              : `Packaging explicitly declares allergen: "${decl}"`,
            source_label_text: decl
          };

          if (existingIdx >= 0) {
            // "declared" overrides "potential_match" or "cross_contact"
            if (!isPrecautionary || dietaryAlerts[existingIdx].state === "potential_match" || dietaryAlerts[existingIdx].state === "insufficient_info") {
              dietaryAlerts[existingIdx] = newAlert;
            }
          } else {
            dietaryAlerts.push(newAlert);
          }
        }
      }
    }
  }

  // Step 5: If ingredients list is EMPTY, declared allergens only certify what is specifically listed!
  if (!hasIngredients) {
    for (const def of activeDefs) {
      const isAddressed = declaredAllergens.some(d => {
        const dl = d.toLowerCase().trim();
        
        const mentionsTrigger = def.declaredAllergenTriggers.some(t => {
          const reg = new RegExp(`\\b${escapeRegex(t.toLowerCase())}\\b`, "i");
          return reg.test(dl);
        });

        const mentionsDirectClaim = def.aliases.some(a => {
          const reg = new RegExp(`\\b${escapeRegex(a.toLowerCase())}\\b`, "i");
          return reg.test(dl);
        }) || dl === def.id || dl === def.label.toLowerCase();

        return mentionsTrigger || mentionsDirectClaim;
      });

      if (!isAddressed && (def.category === "allergen" || def.category === "diet" || def.category === "health_condition")) {
        dietaryAlerts.push({
          preference_id: def.id,
          preference_label: def.label,
          state: "insufficient_info",
          title: `Insufficient Evidence for ${def.label}`,
          explanation: `Packaging lacks full ingredient list to verify absence of ${def.label}.`,
          source_label_text: "Omitted ingredient list"
        });

        return {
          is_compatible: false,
          status: "insufficient_data",
          matched_preferences: userPreferences,
          violations,
          allergen_warnings: [
            ...allergenWarnings,
            `Packaging lacks full ingredient list to verify absence of ${def.label}.`
          ],
          dietary_alerts: dietaryAlerts,
          medical_disclaimer: medicalDisclaimer,
          unsupported_preferences: unsupportedPreferences.length > 0 ? unsupportedPreferences : undefined,
          disclaimers: disclaimers.length > 0 ? disclaimers : undefined
        };
      }
    }
  }

  // Step 6: Compute final compatibility status
  let status: "compatible" | "incompatible" | "precautionary_warning" | "insufficient_data" | "unsupported_preference" = "compatible";
  let isCompatible = true;

  if (violations.length > 0 || allergenWarnings.some(w => w.startsWith("Declared Allergen:"))) {
    status = "incompatible";
    isCompatible = false;
  } else if (unsupportedPreferences.length > 0) {
    status = "unsupported_preference";
    isCompatible = false;
  } else if (hasPrecautionary || allergenWarnings.some(w => w.startsWith("Precautionary:"))) {
    status = "precautionary_warning";
    isCompatible = false;
  }

  // Absence of detected evidence disclaimer: Never declare as 100% allergen-free
  if (isCompatible && activeDefs.length > 0) {
    const verifiedLabels = activeDefs.map(d => d.label).join(", ");
    disclaimers.push(`No detected ${verifiedLabels} ingredients from readable packaging facts. Absence of detected ingredients does not certify complete absence or clinical allergen-free status.`);
  }

  return {
    is_compatible: isCompatible,
    status,
    matched_preferences: userPreferences,
    violations,
    allergen_warnings: allergenWarnings,
    dietary_alerts: dietaryAlerts,
    medical_disclaimer: medicalDisclaimer,
    unsupported_preferences: unsupportedPreferences.length > 0 ? unsupportedPreferences : undefined,
    disclaimers: disclaimers.length > 0 ? disclaimers : undefined
  };
}
