import { CardCategory, CatalogCard } from "../types";

// Compact tuple format: [id, name, category, group, cardType, level, recallCost, usesTokens]
type CardTuple = readonly [
  id: string,
  name: string,
  category: CardCategory,
  group: string,
  cardType: string,
  level: number,
  recallCost: number,
  usesTokens: 0 | 1,
];

const RAW_CARDS: readonly CardTuple[] = [
  // ==================== DOMAIN LEVEL 1 (c001 - c027) ====================
  ["c001", "Rune Ward", "domain", "Arcana", "Spell", 1, 0, 0],
  ["c002", "Unleash Chaos", "domain", "Arcana", "Spell", 1, 1, 1],
  ["c003", "Wall Walk", "domain", "Arcana", "Spell", 1, 1, 0],
  ["c004", "Get Back Up", "domain", "Blade", "Ability", 1, 1, 0],
  ["c005", "Not Good Enough", "domain", "Blade", "Ability", 1, 1, 0],
  ["c006", "Whirlwind", "domain", "Blade", "Ability", 1, 0, 0],
  ["c007", "Deft Maneuvers", "domain", "Bone", "Ability", 1, 0, 0],
  ["c008", "I See It Coming", "domain", "Bone", "Ability", 1, 1, 0],
  ["c009", "Untouchable", "domain", "Bone", "Ability", 1, 1, 0],

  ["c010", "Book of Ava", "domain", "Codex", "Grimoire", 1, 2, 0],
  ["c011", "Book of Illiat", "domain", "Codex", "Grimoire", 1, 2, 0],
  ["c012", "Book of Tyfar", "domain", "Codex", "Grimoire", 1, 2, 0],
  ["c013", "Deft Deceiver", "domain", "Grace", "Ability", 1, 0, 0],
  ["c014", "Enrapture", "domain", "Grace", "Spell", 1, 0, 0],
  ["c015", "Inspirational Words", "domain", "Grace", "Ability", 1, 1, 1],
  ["c016", "Pick and Pull", "domain", "Midnight", "Ability", 1, 0, 0],
  ["c017", "Rain of Blades", "domain", "Midnight", "Spell", 1, 1, 0],
  ["c018", "Uncanny Disguise", "domain", "Midnight", "Spell", 1, 0, 1],

  ["c019", "Gifted Tracker", "domain", "Sage", "Ability", 1, 0, 0],
  ["c020", "Nature's Tongue", "domain", "Sage", "Ability", 1, 0, 0],
  ["c021", "Vicious Entangle", "domain", "Sage", "Spell", 1, 1, 0],
  ["c022", "Bolt Beacon", "domain", "Splendor", "Spell", 1, 1, 0],
  ["c023", "Mending Touch", "domain", "Splendor", "Spell", 1, 1, 0],
  ["c024", "Reassurance", "domain", "Splendor", "Ability", 1, 0, 0],
  ["c025", "Bare Bones", "domain", "Valor", "Ability", 1, 0, 0],
  ["c026", "Forceful Push", "domain", "Valor", "Ability", 1, 0, 0],
  ["c027", "I Am Your Shield", "domain", "Valor", "Ability", 1, 1, 0],

  // ==================== DOMAIN LEVEL 2 (c028 - c045) ====================
  ["c028", "Cinder Grasp", "domain", "Arcana", "Spell", 2, 1, 0],
  ["c029", "Floating Eye", "domain", "Arcana", "Spell", 2, 0, 0],
  ["c030", "A Soldier's Bond", "domain", "Blade", "Ability", 2, 1, 0],
  ["c031", "Reckless", "domain", "Blade", "Ability", 2, 1, 0],
  ["c032", "Ferocity", "domain", "Bone", "Ability", 2, 2, 0],
  ["c033", "Strategic Approach", "domain", "Bone", "Ability", 2, 1, 1],
  ["c034", "Book of Sitil", "domain", "Codex", "Grimoire", 2, 2, 0],
  ["c035", "Book of Vagras", "domain", "Codex", "Grimoire", 2, 2, 0],
  ["c036", "Tell No Lies", "domain", "Grace", "Spell", 2, 1, 0],

  ["c037", "Troublemaker", "domain", "Grace", "Ability", 2, 2, 0],
  ["c038", "Midnight Spirit", "domain", "Midnight", "Spell", 2, 1, 0],
  ["c039", "Shadowbind", "domain", "Midnight", "Spell", 2, 0, 0],
  ["c040", "Conjure Swarm", "domain", "Sage", "Spell", 2, 1, 0],
  ["c041", "Natural Familiar", "domain", "Sage", "Spell", 2, 1, 0],
  ["c042", "Final Words", "domain", "Splendor", "Spell", 2, 1, 0],
  ["c043", "Healing Hands", "domain", "Splendor", "Spell", 2, 1, 0],
  ["c044", "Body Basher", "domain", "Valor", "Ability", 2, 1, 0],
  ["c045", "Bold Presence", "domain", "Valor", "Ability", 2, 0, 0],

  // ==================== DOMAIN LEVEL 3 (c046 - c063) ====================
  ["c046", "Counterspell", "domain", "Arcana", "Spell", 3, 2, 0],
  ["c047", "Flight", "domain", "Arcana", "Spell", 3, 1, 1],
  ["c048", "Scramble", "domain", "Blade", "Ability", 3, 1, 0],
  ["c049", "Versatile Fighter", "domain", "Blade", "Ability", 3, 1, 0],
  ["c050", "Brace", "domain", "Bone", "Ability", 3, 1, 0],
  ["c051", "Tactician", "domain", "Bone", "Ability", 3, 1, 0],
  ["c052", "Book of Korvax", "domain", "Codex", "Grimoire", 3, 2, 0],
  ["c053", "Book of Norai", "domain", "Codex", "Grimoire", 3, 2, 0],
  ["c054", "Hypnotic Shimmer", "domain", "Grace", "Spell", 3, 1, 0],

  ["c055", "Invisibility", "domain", "Grace", "Spell", 3, 1, 1],
  ["c056", "Chokehold", "domain", "Midnight", "Ability", 3, 1, 0],
  ["c057", "Veil of Night", "domain", "Midnight", "Spell", 3, 1, 0],
  ["c058", "Corrosive Projectile", "domain", "Sage", "Spell", 3, 1, 0],
  ["c059", "Towering Stalk", "domain", "Sage", "Spell", 3, 1, 0],
  ["c060", "Second Wind", "domain", "Splendor", "Ability", 3, 2, 0],
  ["c061", "Voice of Reason", "domain", "Splendor", "Ability", 3, 1, 0],
  ["c062", "Critical Inspiration", "domain", "Valor", "Ability", 3, 1, 0],
  ["c063", "Lean on Me", "domain", "Valor", "Ability", 3, 1, 0],

  // ==================== DOMAIN LEVEL 4 (c064 - c081) ====================
  ["c064", "Blink Out", "domain", "Arcana", "Spell", 4, 1, 0],
  ["c065", "Preservation Blast", "domain", "Arcana", "Spell", 4, 2, 0],
  ["c066", "Deadly Focus", "domain", "Blade", "Ability", 4, 2, 0],
  ["c067", "Fortified Armor", "domain", "Blade", "Ability", 4, 0, 0],
  ["c068", "Boost", "domain", "Bone", "Ability", 4, 1, 0],
  ["c069", "Redirect", "domain", "Bone", "Ability", 4, 1, 0],
  ["c070", "Book of Exota", "domain", "Codex", "Grimoire", 4, 3, 0],
  ["c071", "Book of Grynn", "domain", "Codex", "Grimoire", 4, 2, 0],
  ["c072", "Soothing Speech", "domain", "Grace", "Ability", 4, 1, 0],

  ["c073", "Through Your Eyes", "domain", "Grace", "Spell", 4, 1, 0],
  ["c074", "Stealth Expertise", "domain", "Midnight", "Ability", 4, 0, 0],
  ["c075", "Glyph of Nightfall", "domain", "Midnight", "Spell", 4, 1, 0],
  ["c076", "Death Grip", "domain", "Sage", "Spell", 4, 1, 0],
  ["c077", "Healing Field", "domain", "Sage", "Spell", 4, 2, 0],
  ["c078", "Divination", "domain", "Splendor", "Spell", 4, 1, 0],
  ["c079", "Life Ward", "domain", "Splendor", "Spell", 4, 1, 0],
  ["c080", "Goad Them On", "domain", "Valor", "Ability", 4, 1, 0],
  ["c081", "Support Tank", "domain", "Valor", "Ability", 4, 2, 0],

  // ==================== DOMAIN LEVEL 5 (c082 - c099) ====================
  ["c082", "Chain Lightning", "domain", "Arcana", "Spell", 5, 1, 0],
  ["c083", "Premonition", "domain", "Arcana", "Spell", 5, 2, 0],
  ["c084", "Champion's Edge", "domain", "Blade", "Ability", 5, 1, 0],
  ["c085", "Vitality", "domain", "Blade", "Ability", 5, 0, 0],
  ["c086", "Know Thy Enemy", "domain", "Bone", "Ability", 5, 1, 0],
  ["c087", "Signature Move", "domain", "Bone", "Ability", 5, 1, 0],
  ["c088", "Manifest Wall", "domain", "Codex", "Spell", 5, 2, 0],
  ["c089", "Teleport", "domain", "Codex", "Spell", 5, 2, 0],
  ["c090", "Thought Delver", "domain", "Grace", "Spell", 5, 2, 0],

  ["c091", "Words of Discord", "domain", "Grace", "Spell", 5, 1, 0],
  ["c092", "Hush", "domain", "Midnight", "Spell", 5, 1, 0],
  ["c093", "Phantom Retreat", "domain", "Midnight", "Spell", 5, 2, 0],
  ["c094", "Thorn Skin", "domain", "Sage", "Spell", 5, 1, 1],
  ["c095", "Wild Fortress", "domain", "Sage", "Spell", 5, 1, 1],
  ["c096", "Shape Material", "domain", "Splendor", "Spell", 5, 1, 0],
  ["c097", "Smite", "domain", "Splendor", "Spell", 5, 2, 0],
  ["c098", "Armorer", "domain", "Valor", "Ability", 5, 1, 0],
  ["c099", "Rousing Strike", "domain", "Valor", "Ability", 5, 1, 0],

  // ==================== DOMAIN LEVEL 6 (c100 - c117) ====================
  ["c100", "Rift Walker", "domain", "Arcana", "Spell", 6, 2, 0],
  ["c101", "Telekinesis", "domain", "Arcana", "Spell", 6, 0, 0],
  ["c102", "Battle-Hardened", "domain", "Blade", "Ability", 6, 2, 0],
  ["c103", "Rage Up", "domain", "Blade", "Ability", 6, 1, 0],
  ["c104", "Rapid Riposte", "domain", "Bone", "Ability", 6, 0, 0],
  ["c105", "Recovery", "domain", "Bone", "Ability", 6, 1, 0],
  ["c106", "Banish", "domain", "Codex", "Spell", 6, 0, 0],
  ["c107", "Sigil of Retribution", "domain", "Codex", "Spell", 6, 2, 1],
  ["c108", "Never Upstaged", "domain", "Grace", "Ability", 6, 2, 1],

  ["c109", "Share the Burden", "domain", "Grace", "Spell", 6, 0, 0],
  ["c110", "Dark Whispers", "domain", "Midnight", "Spell", 6, 0, 0],
  ["c111", "Mass Disguise", "domain", "Midnight", "Spell", 6, 0, 1],
  ["c112", "Conjured Steeds", "domain", "Sage", "Spell", 6, 0, 0],
  ["c113", "Forager", "domain", "Sage", "Ability", 6, 1, 0],
  ["c114", "Restoration", "domain", "Splendor", "Spell", 6, 2, 1],
  ["c115", "Zone of Protection", "domain", "Splendor", "Spell", 6, 2, 1],
  ["c116", "Inevitable", "domain", "Valor", "Ability", 6, 1, 0],
  ["c117", "Rise Up", "domain", "Valor", "Ability", 6, 2, 0],

  // ==================== DOMAIN LEVEL 7 (c118 - c135) ====================
  ["c118", "Arcana-Touched", "domain", "Arcana", "Ability", 7, 2, 0],
  ["c119", "Cloaking Blast", "domain", "Arcana", "Spell", 7, 2, 0],
  ["c120", "Blade-Touched", "domain", "Blade", "Ability", 7, 1, 0],
  ["c121", "Glancing Blow", "domain", "Blade", "Ability", 7, 1, 0],
  ["c122", "Bone-Touched", "domain", "Bone", "Ability", 7, 2, 0],
  ["c123", "Cruel Precision", "domain", "Bone", "Ability", 7, 1, 0],
  ["c124", "Book of Homet", "domain", "Codex", "Grimoire", 7, 0, 0],
  ["c125", "Codex-Touched", "domain", "Codex", "Ability", 7, 2, 0],
  ["c126", "Endless Charisma", "domain", "Grace", "Ability", 7, 1, 0],

  ["c127", "Grace-Touched", "domain", "Grace", "Ability", 7, 2, 0],
  ["c128", "Midnight-Touched", "domain", "Midnight", "Ability", 7, 2, 0],
  ["c129", "Vanishing Dodge", "domain", "Midnight", "Spell", 7, 1, 0],
  ["c130", "Sage-Touched", "domain", "Sage", "Ability", 7, 2, 0],
  ["c131", "Wild Surge", "domain", "Sage", "Spell", 7, 2, 1],
  ["c132", "Healing Strike", "domain", "Splendor", "Spell", 7, 1, 0],
  ["c133", "Splendor-Touched", "domain", "Splendor", "Ability", 7, 2, 0],
  ["c134", "Shrug It Off", "domain", "Valor", "Ability", 7, 1, 0],
  ["c135", "Valor-Touched", "domain", "Valor", "Ability", 7, 1, 0],

  // ==================== DOMAIN LEVEL 8 (c136 - c153) ====================
  ["c136", "Arcane Reflection", "domain", "Arcana", "Spell", 8, 1, 0],
  ["c137", "Confusing Aura", "domain", "Arcana", "Spell", 8, 2, 1],
  ["c138", "Battle Cry", "domain", "Blade", "Ability", 8, 2, 0],
  ["c139", "Frenzy", "domain", "Blade", "Ability", 8, 3, 0],
  ["c140", "Breaking Blow", "domain", "Bone", "Ability", 8, 3, 0],
  ["c141", "Wrangle", "domain", "Bone", "Ability", 8, 1, 0],
  ["c142", "Book of Vyola", "domain", "Codex", "Grimoire", 8, 2, 0],
  ["c143", "Safe Haven", "domain", "Codex", "Spell", 8, 3, 0],
  ["c144", "Astral Projection", "domain", "Grace", "Spell", 8, 0, 0],

  ["c145", "Mass Enrapture", "domain", "Grace", "Spell", 8, 3, 0],
  ["c146", "Shadowhunter", "domain", "Midnight", "Ability", 8, 2, 0],
  ["c147", "Spellcharge", "domain", "Midnight", "Spell", 8, 1, 1],
  ["c148", "Forest Sprites", "domain", "Sage", "Spell", 8, 2, 0],
  ["c149", "Rejuvenation Barrier", "domain", "Sage", "Spell", 8, 1, 0],
  ["c150", "Shield Aura", "domain", "Splendor", "Spell", 8, 2, 0],
  ["c151", "Stunning Sunlight", "domain", "Splendor", "Spell", 8, 2, 0],
  ["c152", "Full Surge", "domain", "Valor", "Ability", 8, 1, 0],
  ["c153", "Ground Pound", "domain", "Valor", "Ability", 8, 2, 0],

  // ==================== DOMAIN LEVEL 9 (c154 - c171) ====================
  ["c154", "Earthquake", "domain", "Arcana", "Spell", 9, 2, 0],
  ["c155", "Sensory Projection", "domain", "Arcana", "Spell", 9, 0, 0],
  ["c156", "Gore and Glory", "domain", "Blade", "Ability", 9, 2, 0],
  ["c157", "Reaper's Strike", "domain", "Blade", "Ability", 9, 3, 0],
  ["c158", "On the Brink", "domain", "Bone", "Ability", 9, 1, 0],
  ["c159", "Splintering Strike", "domain", "Bone", "Ability", 9, 3, 0],
  ["c160", "Book of Ronin", "domain", "Codex", "Grimoire", 9, 4, 0],
  ["c161", "Disintegration Wave", "domain", "Codex", "Spell", 9, 4, 0],
  ["c162", "Copycat", "domain", "Grace", "Spell", 9, 3, 0],

  ["c163", "Master of the Craft", "domain", "Grace", "Ability", 9, 0, 0],
  ["c164", "Night Terror", "domain", "Midnight", "Spell", 9, 2, 0],
  ["c165", "Twilight Toll", "domain", "Midnight", "Ability", 9, 1, 1],
  ["c166", "Fane of the Wilds", "domain", "Sage", "Ability", 9, 2, 1],
  ["c167", "Plant Dominion", "domain", "Sage", "Spell", 9, 1, 0],
  ["c168", "Overwhelming Aura", "domain", "Splendor", "Spell", 9, 2, 0],
  ["c169", "Salvation Beam", "domain", "Splendor", "Spell", 9, 2, 0],
  ["c170", "Hold the Line", "domain", "Valor", "Ability", 9, 1, 0],
  ["c171", "Lead by Example", "domain", "Valor", "Ability", 9, 3, 0],

  // ==================== DOMAIN LEVEL 10 (c172 - c189) ====================
  ["c172", "Adjust Reality", "domain", "Arcana", "Spell", 10, 1, 0],
  ["c173", "Falling Sky", "domain", "Arcana", "Spell", 10, 1, 0],
  ["c174", "Battle Monster", "domain", "Blade", "Ability", 10, 0, 0],
  ["c175", "Onslaught", "domain", "Blade", "Ability", 10, 3, 0],
  ["c176", "Deathrun", "domain", "Bone", "Ability", 10, 1, 0],
  ["c177", "Swift Step", "domain", "Bone", "Ability", 10, 2, 0],
  ["c178", "Book of Yarrow", "domain", "Codex", "Grimoire", 10, 2, 0],
  ["c179", "Transcendent Union", "domain", "Codex", "Spell", 10, 1, 0],
  ["c180", "Encore", "domain", "Grace", "Spell", 10, 1, 0],

  ["c181", "Notorious", "domain", "Grace", "Ability", 10, 0, 0],
  ["c182", "Eclipse", "domain", "Midnight", "Spell", 10, 2, 0],
  ["c183", "Specter of the Dark", "domain", "Midnight", "Spell", 10, 1, 0],
  ["c184", "Force of Nature", "domain", "Sage", "Spell", 10, 2, 0],
  ["c185", "Tempest", "domain", "Sage", "Spell", 10, 2, 0],
  ["c186", "Invigoration", "domain", "Splendor", "Spell", 10, 3, 0],
  ["c187", "Resurrection", "domain", "Splendor", "Spell", 10, 2, 0],
  ["c188", "Unbreakable", "domain", "Valor", "Ability", 10, 4, 0],
  ["c189", "Unyielding Armor", "domain", "Valor", "Ability", 10, 1, 0],

  // ==================== SUBCLASS - FOUNDATION (c190 - c207) ====================
  ["c190", "Troubadour", "subclass", "Bard", "Foundation", 0, 0, 0],
  ["c191", "Wordsmith", "subclass", "Bard", "Foundation", 0, 0, 0],
  ["c192", "Warden of the Elements", "subclass", "Druid", "Foundation", 0, 0, 0],
  ["c193", "Warden of Renewal", "subclass", "Druid", "Foundation", 0, 0, 0],
  ["c194", "Stalwart", "subclass", "Guardian", "Foundation", 0, 0, 0],
  ["c195", "Vengeance", "subclass", "Guardian", "Foundation", 0, 0, 0],
  ["c196", "Beastbound", "subclass", "Ranger", "Foundation", 0, 0, 0],
  ["c197", "Wayfinder", "subclass", "Ranger", "Foundation", 0, 0, 0],
  ["c198", "Nightwalker", "subclass", "Rogue", "Foundation", 0, 0, 0],

  ["c199", "Syndicate", "subclass", "Rogue", "Foundation", 0, 0, 0],
  ["c200", "Divine Wielder", "subclass", "Seraph", "Foundation", 0, 0, 0],
  ["c201", "Winged Sentinel", "subclass", "Seraph", "Foundation", 0, 0, 0],
  ["c202", "Elemental Origin", "subclass", "Sorcerer", "Foundation", 0, 0, 0],
  ["c203", "Primal Origin", "subclass", "Sorcerer", "Foundation", 0, 0, 0],
  ["c204", "Call of the Brave", "subclass", "Warrior", "Foundation", 0, 0, 0],
  ["c205", "Call of the Slayer", "subclass", "Warrior", "Foundation", 0, 0, 1],
  ["c206", "School of Knowledge", "subclass", "Wizard", "Foundation", 0, 0, 0],
  ["c207", "School of War", "subclass", "Wizard", "Foundation", 0, 0, 0],

  // ==================== SUBCLASS - SPECIALIZATION (c208 - c225) ====================
  ["c208", "Troubadour", "subclass", "Bard", "Specialization", 0, 0, 0],
  ["c209", "Wordsmith", "subclass", "Bard", "Specialization", 0, 0, 0],
  ["c210", "Warden of the Elements", "subclass", "Druid", "Specialization", 0, 0, 0],
  ["c211", "Warden of Renewal", "subclass", "Druid", "Specialization", 0, 0, 0],
  ["c212", "Stalwart", "subclass", "Guardian", "Specialization", 0, 0, 0],
  ["c213", "Vengeance", "subclass", "Guardian", "Specialization", 0, 0, 0],
  ["c214", "Beastbound", "subclass", "Ranger", "Specialization", 0, 0, 0],
  ["c215", "Wayfinder", "subclass", "Ranger", "Specialization", 0, 0, 0],
  ["c216", "Nightwalker", "subclass", "Rogue", "Specialization", 0, 0, 0],

  ["c217", "Syndicate", "subclass", "Rogue", "Specialization", 0, 0, 0],
  ["c218", "Divine Wielder", "subclass", "Seraph", "Specialization", 0, 0, 0],
  ["c219", "Winged Sentinel", "subclass", "Seraph", "Specialization", 0, 0, 0],
  ["c220", "Elemental Origin", "subclass", "Sorcerer", "Specialization", 0, 0, 0],
  ["c221", "Primal Origin", "subclass", "Sorcerer", "Specialization", 0, 0, 0],
  ["c222", "Call of the Brave", "subclass", "Warrior", "Specialization", 0, 0, 0],
  ["c223", "Call of the Slayer", "subclass", "Warrior", "Specialization", 0, 0, 0],
  ["c224", "School of Knowledge", "subclass", "Wizard", "Specialization", 0, 0, 0],
  ["c225", "School of War", "subclass", "Wizard", "Specialization", 0, 0, 0],

  // ==================== SUBCLASS - MASTERY (c226 - c243) ====================
  ["c226", "Troubadour", "subclass", "Bard", "Mastery", 0, 0, 0],
  ["c227", "Wordsmith", "subclass", "Bard", "Mastery", 0, 0, 0],
  ["c228", "Warden of the Elements", "subclass", "Druid", "Mastery", 0, 0, 0],
  ["c229", "Warden of Renewal", "subclass", "Druid", "Mastery", 0, 0, 0],
  ["c230", "Stalwart", "subclass", "Guardian", "Mastery", 0, 0, 0],
  ["c231", "Vengeance", "subclass", "Guardian", "Mastery", 0, 0, 0],
  ["c232", "Beastbound", "subclass", "Ranger", "Mastery", 0, 0, 0],
  ["c233", "Wayfinder", "subclass", "Ranger", "Mastery", 0, 0, 0],
  ["c234", "Nightwalker", "subclass", "Rogue", "Mastery", 0, 0, 0],

  ["c235", "Syndicate", "subclass", "Rogue", "Mastery", 0, 0, 0],
  ["c236", "Divine Wielder", "subclass", "Seraph", "Mastery", 0, 0, 0],
  ["c237", "Winged Sentinel", "subclass", "Seraph", "Mastery", 0, 0, 0],
  ["c238", "Elemental Origin", "subclass", "Sorcerer", "Mastery", 0, 0, 0],
  ["c239", "Primal Origin", "subclass", "Sorcerer", "Mastery", 0, 0, 0],
  ["c240", "Call of the Brave", "subclass", "Warrior", "Mastery", 0, 0, 0],
  ["c241", "Call of the Slayer", "subclass", "Warrior", "Mastery", 0, 0, 0],
  ["c242", "School of Knowledge", "subclass", "Wizard", "Mastery", 0, 0, 0],
  ["c243", "School of War", "subclass", "Wizard", "Mastery", 0, 0, 0],

  // ==================== COMMUNITY (c244 - c252) ====================
  ["c244", "Highborne", "community", "Community", "Community", 0, 0, 0],
  ["c245", "Loreborne", "community", "Community", "Community", 0, 0, 0],
  ["c246", "Orderborne", "community", "Community", "Community", 0, 0, 0],
  ["c247", "Ridgeborne", "community", "Community", "Community", 0, 0, 0],
  ["c248", "Seaborne", "community", "Community", "Community", 0, 0, 1],
  ["c249", "Slyborne", "community", "Community", "Community", 0, 0, 0],
  ["c250", "Underborne", "community", "Community", "Community", 0, 0, 0],
  ["c251", "Wanderborne", "community", "Community", "Community", 0, 0, 0],
  ["c252", "Wildborne", "community", "Community", "Community", 0, 0, 0],

  // ==================== ANCESTRY (c253 - c270) ====================
  ["c253", "Clank", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c254", "Drakona", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c255", "Dwarf", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c256", "Elf", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c257", "Faerie", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c258", "Faun", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c259", "Firbolg", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c260", "Fungril", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c261", "Galapa", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],

  ["c262", "Giant", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c263", "Goblin", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c264", "Halfling", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c265", "Human", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c266", "Infernis", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c267", "Katari", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c268", "Orc", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c269", "Ribbet", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["c270", "Simiah", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],

  // ==================== HOPE & FEAR: DREAD DOMAIN (hf001 - hf021) ====================
  ["hf001", "Blighting Strike", "domain", "Dread", "Spell", 1, 1, 0],
  ["hf002", "Umbral Veil", "domain", "Dread", "Spell", 1, 1, 1],
  ["hf003", "Voice of Dread", "domain", "Dread", "Spell", 1, 0, 0],
  ["hf004", "Hideous Retribution", "domain", "Dread", "Spell", 2, 2, 0],
  ["hf005", "Siphon Essence", "domain", "Dread", "Spell", 2, 1, 0],
  ["hf006", "Shared Trauma", "domain", "Dread", "Spell", 3, 1, 0],
  ["hf007", "Terrify", "domain", "Dread", "Spell", 3, 1, 0],
  ["hf008", "Chains of Affliction", "domain", "Dread", "Spell", 4, 2, 0],
  ["hf009", "Summon Horror", "domain", "Dread", "Spell", 4, 2, 0],

  ["hf010", "Dire Strike", "domain", "Dread", "Spell", 5, 2, 0],
  ["hf011", "Spectral Mist", "domain", "Dread", "Spell", 5, 0, 0],
  ["hf012", "Darkfire", "domain", "Dread", "Spell", 6, 2, 0],
  ["hf013", "Jump Scare", "domain", "Dread", "Spell", 6, 1, 0],
  ["hf014", "Dread-Touched", "domain", "Dread", "Ability", 7, 2, 0],
  ["hf015", "Wall of Hunger", "domain", "Dread", "Spell", 7, 2, 0],
  ["hf016", "Dark Army", "domain", "Dread", "Spell", 8, 2, 1],
  ["hf017", "Eldritch Flesh", "domain", "Dread", "Spell", 8, 1, 0],
  ["hf018", "Damnation", "domain", "Dread", "Spell", 9, 2, 0],

  ["hf019", "Savor the Anguish", "domain", "Dread", "Spell", 9, 1, 0],
  ["hf020", "Avatar of Terror", "domain", "Dread", "Spell", 10, 2, 0],
  ["hf021", "Invoke Torment", "domain", "Dread", "Spell", 10, 2, 0],

  // ==================== HOPE & FEAR: SUBCLASSES (hf022 - hf045) ====================
  ["hf022", "Executioners Guild", "subclass", "Assassin", "Foundation", 0, 0, 0],
  ["hf023", "Executioners Guild", "subclass", "Assassin", "Specialization", 0, 0, 0],
  ["hf024", "Executioners Guild", "subclass", "Assassin", "Mastery", 0, 0, 0],
  ["hf025", "Poisoners Guild", "subclass", "Assassin", "Foundation", 0, 0, 1],
  ["hf026", "Poisoners Guild", "subclass", "Assassin", "Specialization", 0, 0, 0],
  ["hf027", "Poisoners Guild", "subclass", "Assassin", "Mastery", 0, 0, 0],

  ["hf028", "Juggernaut", "subclass", "Brawler", "Foundation", 0, 0, 0],
  ["hf029", "Juggernaut", "subclass", "Brawler", "Specialization", 0, 0, 0],
  ["hf030", "Juggernaut", "subclass", "Brawler", "Mastery", 0, 0, 0],
  ["hf031", "Martial Artist", "subclass", "Brawler", "Foundation", 0, 0, 0],
  ["hf032", "Martial Artist", "subclass", "Brawler", "Specialization", 0, 0, 0],
  ["hf033", "Martial Artist", "subclass", "Brawler", "Mastery", 0, 0, 0],
  ["hf034", "Pact of the Endless", "subclass", "Warlock", "Foundation", 0, 0, 0],
  ["hf035", "Pact of the Endless", "subclass", "Warlock", "Specialization", 0, 0, 0],
  ["hf036", "Pact of the Endless", "subclass", "Warlock", "Mastery", 0, 0, 0],

  ["hf037", "Pact of the Wrathful", "subclass", "Warlock", "Foundation", 0, 0, 0],
  ["hf038", "Pact of the Wrathful", "subclass", "Warlock", "Specialization", 0, 0, 0],
  ["hf039", "Pact of the Wrathful", "subclass", "Warlock", "Mastery", 0, 0, 0],
  ["hf040", "Hedge", "subclass", "Witch", "Foundation", 0, 0, 1],
  ["hf041", "Hedge", "subclass", "Witch", "Specialization", 0, 0, 1],
  ["hf042", "Hedge", "subclass", "Witch", "Mastery", 0, 0, 1],
  ["hf043", "Moon", "subclass", "Witch", "Foundation", 0, 0, 0],
  ["hf044", "Moon", "subclass", "Witch", "Specialization", 0, 0, 0],
  ["hf045", "Moon", "subclass", "Witch", "Mastery", 0, 0, 1],

  // ==================== HOPE & FEAR: ANCESTRIES & COMMUNITIES (hf046 - hf057) ====================
  ["hf046", "Aetheris", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf047", "Earthkin", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf048", "Emberkin", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf049", "Skykin", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf050", "Tidekin", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf051", "Gnome", "ancestry", "Ancestry", "Ancestry", 0, 0, 0],
  ["hf052", "Duneborne", "community", "Community", "Community", 0, 0, 0],
  ["hf053", "Freeborne", "community", "Community", "Community", 0, 0, 0],
  ["hf054", "Frostborne", "community", "Community", "Community", 0, 0, 0],

  ["hf055", "Hearthborne", "community", "Community", "Community", 0, 0, 0],
  ["hf056", "Reborne", "community", "Community", "Community", 0, 0, 0],
  ["hf057", "Warborne", "community", "Community", "Community", 0, 0, 0],

  // ==================== HOPE & FEAR: TRANSFORMATIONS (hf058 - hf063) ====================
  ["hf058", "Demigod", "transformation", "Transformation", "Transformation", 0, 0, 0],
  ["hf059", "Ghost", "transformation", "Transformation", "Transformation", 0, 0, 0],
  ["hf060", "Reanimated", "transformation", "Transformation", "Transformation", 0, 0, 0],
  ["hf061", "Shapeshifter", "transformation", "Transformation", "Transformation", 0, 0, 0],
  ["hf062", "Vampire", "transformation", "Transformation", "Transformation", 0, 0, 1],
  ["hf063", "Werewolf", "transformation", "Transformation", "Transformation", 0, 0, 0],
];

export const OFFICIAL_CARDS: CatalogCard[] = RAW_CARDS.map(
  ([id, name, category, group, cardType, level, recallCost, usesTokens]) => ({
    id,
    name,
    category,
    group,
    cardType,
    level,
    recallCost,
    usesTokens: usesTokens === 1,
    image: `/cards/${id}.webp`,
  })
);

export const OFFICIAL_CARDS_BY_ID: Record<string, CatalogCard> = {};
for (const card of OFFICIAL_CARDS) {
  OFFICIAL_CARDS_BY_ID[card.id] = card;
}

export const DOMAIN_NAMES = [
  "Arcana",
  "Blade",
  "Bone",
  "Codex",
  "Dread",
  "Grace",
  "Midnight",
  "Sage",
  "Splendor",
  "Valor",
] as const;

export const CLASS_NAMES = [
  "Assassin",
  "Bard",
  "Brawler",
  "Druid",
  "Guardian",
  "Ranger",
  "Rogue",
  "Seraph",
  "Sorcerer",
  "Warlock",
  "Warrior",
  "Witch",
  "Wizard",
] as const;

export function getCardAccentColor(group: string): string {
  switch (group.toLowerCase()) {
    case "arcana":
    case "sorcerer":
      return "#a855f7";
    case "blade":
    case "warrior":
    case "assassin":
      return "#ef4444";
    case "bone":
    case "ranger":
    case "brawler":
      return "#94a3b8";
    case "codex":
    case "wizard":
      return "#3b82f6";
    case "dread":
    case "warlock":
      return "#7e22ce";
    case "grace":
    case "bard":
      return "#ec4899";
    case "midnight":
    case "rogue":
      return "#6366f1";
    case "sage":
    case "druid":
    case "witch":
      return "#22c55e";
    case "splendor":
    case "seraph":
      return "#eab308";
    case "valor":
    case "guardian":
      return "#f97316";
    case "community":
      return "#14b8a6";
    case "ancestry":
      return "#f59e0b";
    case "transformation":
      return "#d946ef";
    default:
      return "#a78bfa";
  }
}
