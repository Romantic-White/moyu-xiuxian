export type RarityId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type EquipSlot =
  | 'weapon'
  | 'armor'
  | 'seal'
  | 'jade'
  | 'boots'
  | 'artifact';

export type StatKey =
  | 'maxHp'
  | 'atk'
  | 'def'
  | 'critChance'
  | 'critMult'
  | 'atkSpeed'
  | 'lifesteal'
  | 'penetration'
  | 'comboChance'
  | 'dodgeChance'
  | 'dmgReduce'
  | 'qiGainPct'
  | 'stoneGainPct'
  | 'dropLuck'
  | 'skillPowerPct'
  | 'petPowerPct';

export type GearSetId = 'qinglian' | 'jiuxiao' | 'xuanwu' | 'taixu';

export type ElementRootId = 'metal' | 'wood' | 'water' | 'fire' | 'earth';

export type PetId = 'crane' | 'fox' | 'turtle' | 'dragon';

export type PillId = 'peiyuan' | 'juqi' | 'xisui' | 'wudao';

export type NumberFormatMode = 'zh' | 'en' | 'sci';

export type MonsterShape =
  | 'fox'
  | 'wisp'
  | 'ape'
  | 'spider'
  | 'serpent'
  | 'golem'
  | 'bat'
  | 'bird'
  | 'scorpion'
  | 'swordspirit'
  | 'demon'
  | 'dragon';

/** 全 5 大秘境 30 种命名妖兽 1 对 1 专属像素精灵标识 */
export type MonsterSpriteId =
  | 'monster_fox'
  | 'monster_wisp'
  | 'monster_ape'
  | 'monster_spider'
  | 'monster_fox_king'
  | 'monster_ape_king'
  | 'monster_serpent'
  | 'monster_golem'
  | 'monster_bat'
  | 'monster_poison_spider'
  | 'monster_ice_serpent'
  | 'monster_bat_king'
  | 'monster_bird'
  | 'monster_lava_golem'
  | 'monster_scorpion'
  | 'monster_fire_fox'
  | 'monster_phoenix'
  | 'monster_scorpion_king'
  | 'monster_swordspirit'
  | 'monster_demon'
  | 'monster_thunder_bat'
  | 'monster_sword_golem'
  | 'monster_sword_lord'
  | 'monster_dragon'
  | 'monster_star_wisp'
  | 'monster_sky_demon'
  | 'monster_star_sword'
  | 'monster_void_serpent'
  | 'monster_astral_dragon'
  | 'monster_chaos_lord'
  | 'monster_frost_wolf'
  | 'monster_snow_spirit'
  | 'monster_ice_bear'
  | 'monster_ice_phoenix'
  | 'monster_bone_knight'
  | 'monster_soul_lantern'
  | 'monster_nether_king'
  | 'monster_bronze_guard'
  | 'monster_golden_roc'
  | 'monster_thunder_bull'
  | 'monster_thunder_lord'
  | 'monster_chaos_beast'
  | 'monster_primordial_god';

export interface StatModifier {
  stat: StatKey;
  kind: 'flat' | 'pct';
  value: number;
}

export interface EquipmentItem {
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: RarityId;
  itemLevel: number; // 1 ~ 无限，对应穿戴等级要求
  setId?: GearSetId;
  baseMod: StatModifier;
  affixes: StatModifier[];
  locked: boolean;
  power: number;
  obtainedAt: number;
}

export type ActiveSkillId =
  | 'sword_slash'
  | 'sky_thunder'
  | 'lotus_guard'
  | 'flame_ring'
  | 'myriad_swords'
  | 'blood_blade'
  | 'frost_bind'
  | 'star_fall';

export type PassiveSkillId = 'spirit_focus' | 'iron_body';

export type SkillId = ActiveSkillId | PassiveSkillId;

export interface SkillDefinition {
  id: SkillId;
  name: string;
  tag: string;
  kind: 'active' | 'passive';
  cooldown: number;
  unlockLevel: number; // 解锁所需道行等级
  description: (level: number) => string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
}

export interface ActiveSetStatus {
  id: GearSetId;
  name: string;
  count: number;
  tier2Active: boolean;
  tier4Active: boolean;
  bonus2Text: string;
  bonus4Text: string;
}

export interface ComputedStats {
  maxHp: number;
  atk: number;
  def: number;
  critChance: number;
  critMult: number;
  atkSpeed: number;
  lifesteal: number;
  penetration: number;
  comboChance: number;
  dodgeChance: number;
  dmgReduce: number;
  qiGainMult: number;
  stoneGainMult: number;
  dropLuck: number;
  skillPowerMult: number;
  petPowerMult: number;
  cdReduce: number;
  activeSets: ActiveSetStatus[];
  combatPower: number;
}

export interface SaveData {
  version: 3;
  daoName: string;
  playerLevel: number; // 道行等级 Lv.1 ~ 无限（每 10 级一次大劫突破）
  tribulationStage: number; // 已完成的渡劫次数（0, 1, 2...）
  qi: number;
  stones: number;
  herbs: number;
  bagCapacity: number;
  totalKills: number;
  totalBossKills: number;
  floor: number;
  maxFloor: number;
  wave: number;
  autoAdvance: boolean;
  autoBreakthrough: boolean;
  autoSalvageRarity: number;
  equipped: Record<EquipSlot, EquipmentItem | null>;
  slotEnhance: Record<EquipSlot, number>;
  bag: EquipmentItem[];
  skills: Record<SkillId, number>;
  equippedSkills: ActiveSkillId[];
  roots: Record<ElementRootId, number>;
  pets: Record<PetId, number>;
  activePet: PetId | null;
  pills: Record<PillId, number>;
  pityMid: number;
  pityHigh: number;
  soundEnabled: boolean;
  numberFormat: NumberFormatMode;
  lastSavedAt: number;
  createdAt: number;
}

export interface EnemyState {
  id: number;
  slotIndex: number;
  name: string;
  title: string;
  isBoss: boolean;
  level: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  atkInterval: number;
  atkTimer: number;
  qiReward: number;
  stoneReward: number;
  herbReward: number;
  color: string;
  shape: MonsterShape;
  spriteId: MonsterSpriteId;
  debuffVulnTimer: number;
  freezeTimer: number;
}

export interface CombatLogEntry {
  id: number;
  time: string;
  text: string;
  tone: 'normal' | 'crit' | 'loot' | 'realm' | 'boss' | 'system';
}

export interface OfflineReport {
  id: number;
  rawElapsedSec: number;
  elapsedSec: number;
  capped: boolean;
  floor: number;
  levelBefore: number;
  levelAfter: number;
  kills: number;
  qiGained: number;
  stonesGained: number;
  herbsGained: number;
  itemsKept: EquipmentItem[];
  itemsSalvaged: number;
  salvageStones: number;
}

export interface VisualEvent {
  type:
    | 'player_slash'
    | 'player_combo'
    | 'pet_attack'
    | 'damage_pop'
    | 'skill_sword'
    | 'skill_thunder'
    | 'skill_lotus'
    | 'skill_flame'
    | 'skill_myriad'
    | 'skill_blood'
    | 'skill_frost'
    | 'skill_star'
    | 'enemy_hit'
    | 'player_dodge'
    | 'enemy_death'
    | 'loot_drop'
    | 'breakthrough'
    | 'breakthrough_fail'
    | 'player_recover';
  targetSlot?: number;
  targetSlots?: number[];
  value?: number;
  isCrit?: boolean;
  rarity?: RarityId;
  color?: string;
  label?: string;
}

export interface RuntimeState {
  playerHp: number;
  playerShield: number;
  playerAtkTimer: number;
  petAtkTimer: number;
  skillCooldowns: Record<SkillId, number>;
  enemies: EnemyState[];
  recoveringTimer: number;
  bossTimer: number;
  dpsWindowDamage: number;
  dpsSample: number;
  logs: CombatLogEntry[];
  pendingOfflineReport: OfflineReport | null;
}
