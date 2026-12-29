import type Decimal from 'break_eternity.js';

export type BigNum = Decimal;

export type RarityId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type MonsterRarity = 'common' | 'elite' | 'boss' | 'ancient' | 'sovereign';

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
  | 'petPowerPct'
  | 'finalDmgPct';

export type GearSetId =
  | 'qinglian'
  | 'jiuxiao'
  | 'xuanwu'
  | 'taixu'
  | 'chiyan'
  | 'youming'
  | 'xuanbing'
  | 'hongmeng';

export type ElementRootId = 'metal' | 'wood' | 'water' | 'fire' | 'earth';

export type DaoHeartId = 'none' | 'lone_sword' | 'beast_lord' | 'blood_demon' | 'iron_aegis';

export type LoadoutPreset = 'balanced' | 'keep_set' | 'burst' | 'tank';

export type SkillSchool =
  | 'sword'
  | 'thunder'
  | 'flame'
  | 'frost'
  | 'blood'
  | 'guard'
  | 'star'
  | 'beast';

export type BossTraitId =
  | 'aegis_shield'
  | 'frenzy'
  | 'thorns'
  | 'mist_evade'
  | 'elem_ward'
  | 'heart_demon';

export type PetId =
  | 'crane'
  | 'fox'
  | 'turtle'
  | 'dragon'
  | 'white_tiger'
  | 'qilin'
  | 'phoenix'
  | 'roc'
  | 'ice_phoenix'
  | 'chaos_beast';

export type NatalArtifactId =
  | 'bamboo_swords'
  | 'chaos_bell'
  | 'creation_jade'
  | 'soul_banner'
  | 'demon_pot';

export type ArtifactInscriptionId =
  | 'ten_kill_thunder'
  | 'immortal_body'
  | 'gold_touch'
  | 'shield_devour'
  | 'combo_master'
  | 'eternal_intent'
  | 'beast_frenzy'
  | 'flame_eternal'
  | 'star_resonance'
  | 'blood_harvest'
  | 'mirror_breaker'
  | 'lucky_dragon';

export type CaveArrayFocus = 'qi' | 'fortune' | 'forge' | 'combat';

export type DamageSourceCategory = 'basic' | 'skill' | 'combo' | 'pet' | 'artifact' | 'set_reflect';

export type DamageMeterMode = 'session' | 'boss';

export interface DamageMeterEntry {
  key: string;
  label: string;
  category: DamageSourceCategory;
  color: string;
  totalDamage: BigNum;
  hits: number;
  crits: number;
}

export interface DamageMeterState {
  mode: DamageMeterMode;
  startedAt: number;
  totalDamage: BigNum;
  bossName?: string;
  entries: Record<string, DamageMeterEntry>;
}

export interface BuildLoadoutSlot {
  name: string;
  daoHeart: DaoHeartId;
  equippedSkills: ActiveSkillId[];
  activePets: PetId[];
  mainRoot: ElementRootId;
  loadoutPreset: LoadoutPreset;
  natalArtifactId: NatalArtifactId;
  inscriptions: ArtifactInscriptionId[];
  caveArrayFocus: CaveArrayFocus;
  savedAt: number;
}

export type ExpeditionZoneId = 'herb_valley' | 'sword_tomb' | 'lava_abyss' | 'astral_sea';

export type TacticalElixirId =
  | 'tribulation_ward'
  | 'berserk_fury'
  | 'fortune_seeker'
  | 'dao_enlightenment';

export type HeavenlyVowId =
  | 'no_pills'
  | 'one_skill'
  | 'three_gear'
  | 'swift_horde'
  | 'no_pets'
  | 'mirror_gauntlet';

export interface NatalArtifactSave {
  id: NatalArtifactId;
  level: number;
  inscriptions: ArtifactInscriptionId[];
  unlockedInscriptions: ArtifactInscriptionId[];
}

export interface ExpeditionSlotState {
  zoneId: ExpeditionZoneId;
  petId: PetId;
  startedAt: number;
  durationSec: number;
}

export interface CaveAbodeSave {
  veinLevel: number;
  arrayFocus: CaveArrayFocus;
  elixirs: Record<TacticalElixirId, number>;
  autoElixirs: Record<TacticalElixirId, boolean>;
  expeditions: ExpeditionSlotState[];
}

export interface TempBuffState {
  id: string;
  label: string;
  color: string;
  remainingSec: number;
  dmgPct?: number;
  atkSpeedPct?: number;
  critBonus?: number;
  dmgReduceBonus?: number;
  qiMultAdd?: number;
  herbMultAdd?: number;
  dropLuckAdd?: number;
  stoneMultAdd?: number;
  tribulationRateBonus?: number;
}

export interface ActiveVowState {
  id: HeavenlyVowId;
  targetFloor: number;
  startedAt: number;
}

export type SectDoctrineId =
  | 'sword_sect'
  | 'alchemy_sect'
  | 'forge_sect'
  | 'beast_sect'
  | 'slack_sect';

export type SectDiscipleId =
  | 'disciple_sword'
  | 'disciple_pill'
  | 'disciple_forge'
  | 'disciple_beast'
  | 'disciple_slack';

export type SectLawId =
  | 'auto_expedition'
  | 'auto_encounter_refine'
  | 'dual_artifact'
  | 'auto_sect_tribute'
  | 'sect_leap_boost'
  | 'sect_grand_array';

export interface SectSaveState {
  founded: boolean;
  name: string;
  doctrine: SectDoctrineId;
  daoYun: BigNum;
  disciples: Record<SectDiscipleId, number>;
  laws: SectLawId[];
  subArtifactId?: NatalArtifactId | null;
}

export type BountyKind =
  | 'kill_mobs'
  | 'kill_boss'
  | 'combo_or_crit'
  | 'shield_break'
  | 'reforge_once'
  | 'encounter_once'
  | 'spend_upgrade'
  | 'fever_trigger';

export type BountyRewardKind = 'essence' | 'daoyun' | 'elixir' | 'slip';

export interface BountySlotState {
  id: string;
  kind: BountyKind;
  label: string;
  target: number;
  progress: number;
  rewardKind: BountyRewardKind;
  rewardAmt: number;
}

export interface BountySaveState {
  slots: BountySlotState[];
  completedCount: number;
}

export interface GoldenOrbState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  age: number;
  duration: number;
  phase: number;
  kind: 'gold' | 'jade';
}

export type PillId =
  | 'peiyuan'
  | 'juqi'
  | 'xisui'
  | 'wudao'
  | 'jiuzhuan'
  | 'hunyuan'
  | 'zixiao'
  | 'niepan'
  | 'taixu_pill'
  | 'hongmeng_pill'
  | 'taichu_dan'
  | 'dadao_dan'
  | 'hundun_yan'
  | 'wanjie_dan';

export type ChallengeMode = 'tower' | 'herb' | 'sword' | 'hunt';

export type TrialRunMode = 'single' | 'auto_next' | 'auto_repeat';

export interface ActiveChallengeState {
  mode: ChallengeMode;
  stage: number;
  wave: number;
  totalWaves: number;
  autoRepeat?: boolean;
  autoNext?: boolean;
  respawnTimer?: number;
  repeatCount?: number;
}

export type NumberFormatMode = 'zh' | 'en' | 'sci';

export type PlayerSkinId =
  | 'default'
  | 'jindan_dao'
  | 'tower_slayer'
  | 'sword_ancestor'
  | 'hunt_warlord'
  | 'beast_sovereign'
  | 'astral_monarch'
  | 'asura_blood'
  | 'primordial_lord'
  | 'friend_linglin'
  | 'friend_qi777'
  | 'friend_yandiancan'
  | 'friend_layu';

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

/** 全秘境与镇妖塔像素精灵标识（含基础物种与新增物种） */
export type MonsterSpriteId = string;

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
  | 'star_fall'
  | 'void_cleave'
  | 'nether_flames'
  | 'dao_aegis'
  | 'heaven_tribulation'
  | 'beast_roar'
  | 'primordial_slash';

export type PassiveSkillId =
  | 'spirit_focus'
  | 'pass_fortune_vein'
  | 'iron_body'
  | 'pass_aegis_wall'
  | 'pass_blade_edge'
  | 'pass_swift_wind'
  | 'pass_keen_eye'
  | 'pass_armor_pierce'
  | 'pass_zen_cd'
  | 'pass_lucky_star'
  | 'pass_final_dao'
  | 'tower_pass_fox'
  | 'tower_pass_flame'
  | 'tower_pass_sword'
  | 'tower_pass_soul'
  | 'tower_pass_thunder'
  | 'tower_pass_star'
  | 'tower_pass_dao'
  | 'hunt_pass_slayer'
  | 'hunt_pass_devour';

export type SkillId = ActiveSkillId | PassiveSkillId;

export interface SkillDefinition {
  id: SkillId;
  name: string;
  tag: string;
  kind: 'active' | 'passive';
  cooldown: number;
  unlockLevel: number; // 解锁所需道行等级
  unlockTowerStage?: number; // 需通关镇妖塔第 N 重方可解锁
  unlockSwordStage?: number; // 需通关古剑试炼第 N 关方可解锁
  unlockHuntStage?: number; // 需通关洪荒猎场第 N 阶方可解锁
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
  tier6Active: boolean;
  bonus2Text: string;
  bonus4Text: string;
  bonus6Text: string;
}

export interface ComputedStats {
  maxHp: BigNum;
  atk: BigNum;
  def: BigNum;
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
  skillPowerMult: BigNum;
  petPowerMult: BigNum;
  finalDmgMult: number;
  cdReduce: number;
  activeSets: ActiveSetStatus[];
  combatPower: BigNum;
  // 独立乘区与特权明细（无限大数，彻底解除 1e30 / 1e60 / 1e120 / 1e240 硬顶）
  realmBreakMult: BigNum;
  rootMult: BigNum;
  pillMult: BigNum;
  petAuraMult: BigNum;
  passiveMult: BigNum;
  bestiaryDmgMult: number;
  talentDmgMult: BigNum;
  ascensionMult: BigNum;
  trialDominationMult: BigNum;
  overflowDmgMult: number;
  overflowHpMult: number;
  overflowCritBonus: number;
  maxEquippedSkills: number;
  maxActivePets: number;
  extraSlashChance: number;
  skillCdRefundChance: number;
  petSpeedBoost: number;
  pctHpDmg: number; // 斩神百分比真伤比例（目标最大气血%）
  setDmgMult: number; // 套装独立伤害乘区
  setHpMult: number; // 套装独立气血乘区
  setSkillMult: number; // 套装独立神通乘区
  setPetMult: number; // 套装独立灵兽乘区
  setResMult: number; // 套装独立收益乘区
  setBonusScale: number; // 星图套装共鸣增幅倍率
  setReflectPct: number; // 反震自身最大气血%（玄武4件+星图金刚反震）
  setShieldOnHitPct: number; // 玄武4件受击免伤转盾比例
  // 五行灵根主辅定脉与相生机制
  mainRoot: ElementRootId;
  subRoot: ElementRootId;
  rootSynergyLv: number; // min(主脉, 辅脉) 相生重数
  rootHarmonyMult: number; // 五行圆满均衡倍率
  // 无尽星图巅峰（混沌道果注入，无顶递增）
  chaosInfusionLevel: number;
  chaosInfusionMult: BigNum;
  // 星图 5 大星域深度战斗联动机制（纯正向质变）
  swordIntentPerStack: number; // 剑意叠层每层增伤（最高 10 层，满层触发剑意爆发）
  bossDmgBonus: number; // 对妖王/首领专属增伤
  bossExecutePct: number; // 妖王斩杀阈值（血量低于该比例触发斩杀真伤）
  petCdHaste: number; // 灵兽出手缩减全主动神通冷却（秒）
  skillPetFollowupChance: number; // 释放主动神通触发灵兽追加协战概率
  overhealShieldRatio: number; // 溢出吸血/回血转化为护盾比例
  shieldDmgBonus: number; // 持有护盾时全伤害增幅
  critLightningChance: number; // 会心触发连锁天雷追击概率
  skillEchoChance: number; // 释放主动神通触发重鸣连发概率
  bossDoubleLootChance: number; // 斩杀妖王触发天机双宝额外掉落概率
  offlineMult: number;
  extraOfflineHours: number;
  // V0.7 本命道心与神兽/神通羁绊构筑联动
  daoHeart: DaoHeartId;
  petBondDmgMult: number;
  petBondSpeedBonus: number;
  petBondResBonus: number;
  petBondCritBonus: number;
  petBondPctHpDmg: number;
  petBondFourBeasts: boolean;
  activePetBondIds: string[];
  activeSkillComboIds: string[];
  // V0.8 本命法宝、洞府灵脉与天道誓约世界体系
  artifactMult: BigNum;
  caveMult: BigNum;
  vowMult: BigNum;
  activeInscriptions: ArtifactInscriptionId[];
  maxArtifactInscriptions: number;
  maxExpeditionSlots: number;
  maxEncounterSlips: number;
  // V1.0 开宗立派（宗门全局乘区、道韵产出与自动化法则）
  sectMult: BigNum;
  sectDaoYunPerMin: BigNum;
  sectLaws: SectLawId[];
  // V1.1 预计算热点查询表（避免战斗热路径重复线性查找）
  setTiers: Record<GearSetId, 0 | 2 | 4 | 6>;
  inscriptionSet: ReadonlySet<ArtifactInscriptionId>;
}

export interface AutoSalvageConfig {
  enabled: boolean;
  maxRarity: RarityId | -1; // 自动炼化 <= 此品质的装备（-1 表示不按品质过滤）
  salvageLowerPower: boolean; // 无论品质高低或是否套装，战力 <= 当前穿戴同槽位装备即自动炼化
  keepSets: boolean; // 品质炼化时保留套装装备
  keepHigherPower: boolean; // 保留战力高于当前穿戴的装备
  salvageReplacedOnEquip?: boolean; // 一键换装时直接炼化换下来的未锁定旧装备
}

export interface SaveData {
  version: 6;
  daoName: string;
  playerLevel: number; // 道行等级 Lv.1 ~ 无限（每 100 级一次大劫突破）
  tribulationStage: number; // 已完成的渡劫次数（0, 1, 2...）
  highestTribulationStage?: number; // 历史最高已渡劫阶（飞升重爬已渡之劫极速必成）
  qi: BigNum;
  stones: BigNum;
  herbs: BigNum;
  bagCapacity: number;
  totalKills: number;
  totalBossKills: number;
  totalSalvaged?: number;
  totalForged?: number;
  floor: number;
  maxFloor: number;
  wave: number;
  autoAdvance: boolean;
  bossRush?: boolean;
  autoBreakthrough: boolean;
  breakthroughFailStreak?: number;
  trialAutoRepeat?: boolean;
  trialMode?: TrialRunMode;
  autoSalvageRarity: number;
  autoSalvage: AutoSalvageConfig;
  equipped: Record<EquipSlot, EquipmentItem | null>;
  slotEnhance: Record<EquipSlot, number>;
  bag: EquipmentItem[];
  skills: Record<SkillId, number>;
  equippedSkills: ActiveSkillId[];
  roots: Record<ElementRootId, number>;
  mainRoot?: ElementRootId;
  pets: Record<PetId, number>;
  activePet: PetId | null;
  activePets: PetId[];
  pills: Record<PillId, number>;
  bestiary: Record<string, number>;
  talentNodes: string[];
  chaosInfusion?: number; // 无尽星图「混沌道果」可无限投入等级（消化 F2500+ 溢出道果，洗点全额返还）
  forgeWishSet?: GearSetId | null; // 炼宝定轨许愿套装（40% 概率定向出该套装）
  migrationTalentBonus?: number; // 旧档迁移补足的道果点差额（不倒扣玩家原有加点）
  ascensionCount: number;
  ascensionPoints: number;
  ascensionBestFloor: number;
  ascensionBracketUsed?: number; // 当前层段已消耗的「圆满轮回」满额次数（0~3）
  ascensionBracketFloor?: number; // 上次重置「圆满轮回」额度的基准历史层数
  towerCleared: number; // 已通关镇妖塔最高关数
  herbCleared: number; // 已通关灵药秘境（妖潮护丹）最高关数
  swordCleared: number; // 已通关古剑试炼（20秒极速斩碑）最高关数
  huntCleared: number; // 已通关洪荒猎场（双王夹击）最高关数
  pityMid: number;
  pityHigh: number;
  soundEnabled: boolean;
  bgmEnabled?: boolean;
  sfxVolume?: number;
  bgmVolume?: number;
  guideDismissed?: boolean;
  totalReforged?: number;
  powerSaver?: boolean; // 手机挂机省电模式（15fps + 简化特效）
  disableShake?: boolean; // 关闭战斗画面抖动与微顿帧
  disableFloatingText?: boolean; // 关闭战斗飘字（伤害/回血/掉宝/状态文字，提升流畅度）
  disableBanners?: boolean; // 关闭妖王降临、重整妖潮与天劫过场横幅
  activeSkin?: PlayerSkinId; // 当前穿戴道尊法相皮肤
  unlockedSkins?: PlayerSkinId[]; // 已解锁皮肤清单（解锁即永久生效收藏加成）
  achievements?: string[]; // 已达成成就 ID 列表
  redeemedCodes?: string[]; // 已领取的本地兑换码列表（每个存档限领一次）
  daoHeart?: DaoHeartId; // V0.7 本命道心流派
  loadoutPreset?: LoadoutPreset; // V0.7 一键换装偏好方案
  stealthSeconds?: number; // V0.7 老板键潜修累计秒数
  stealthActions?: number; // V0.7 老板键伪装界面悄悄完成突破/换装次数
  // V0.8 本命法宝、秘境奇遇、洞府丹房与天道誓约（全可选字段，100% 向后兼容）
  artifactEssence?: BigNum;
  natalArtifact?: NatalArtifactSave;
  encounterSlips?: number;
  encounterTimerSec?: number;
  activeEncounterId?: string | null;
  encounterHistory?: string[];
  totalEncounters?: number;
  tempBuffs?: TempBuffState[];
  cave?: CaveAbodeSave;
  activeVow?: ActiveVowState | null;
  completedVows?: HeavenlyVowId[];
  buildLoadouts?: Array<BuildLoadoutSlot | null>;
  activeBuildSlot?: number | null;
  // V1.0 开宗立派（可选字段，100% 向后兼容）
  sect?: SectSaveState;
  // V1.1 仙途悬赏（可选字段，100% 向后兼容）
  bounties?: BountySaveState;
  numberFormat: NumberFormatMode;
  lastSavedAt: number;
  createdAt: number;
}

export interface EnemyState {
  id: number;
  slotIndex: number;
  bestiaryId: string; // 图鉴唯一条目 ID（含同皮肤配色变体与镇妖塔专属 Boss）
  name: string;
  title: string;
  isBoss: boolean;
  monsterRarity: MonsterRarity;
  isMutant?: boolean; // 野外随机异变精英
  towerStage?: number; // 非空代表当前正在挑战镇妖塔第 N 关
  challengeMode?: ChallengeMode; // 所属历练挑战模式
  challengeStage?: number; // 所属历练关卡编号
  level: number;
  maxHp: BigNum;
  hp: BigNum;
  atk: BigNum;
  def: BigNum;
  atkInterval: number;
  atkTimer: number;
  qiReward: BigNum;
  stoneReward: BigNum;
  herbReward: BigNum;
  color: string;
  shape: MonsterShape;
  spriteId: MonsterSpriteId;
  paletteHue?: number; // 可选克制色相偏移（每物种最多 2~3 套配色）
  paletteSat?: number;
  debuffVulnTimer: number;
  freezeTimer: number;
  woodMarkTimer?: number; // 木生火「灼魂木印」持续时间（秒）
  executedOnce?: boolean; // 剑道星域「妖王斩杀」每只妖王限触发一次
  // V0.7 妖王词缀与机制状态
  traits?: BossTraitId[];
  element?: ElementRootId;
  shield?: BigNum;
  maxShield?: BigNum;
  shieldRegenTimer?: number;
  shieldBrokenTimer?: number;
  frenzyActive?: boolean;
  mistTimer?: number;
  mistActiveTimer?: number;
  burnTimer?: number;
  burnPower?: BigNum;
  shockTimer?: number;
  mirrorSkillTimer?: number;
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
  floorBefore?: number;
  levelBefore: number;
  levelAfter: number;
  tribulationsCleared?: number;
  kills: number;
  qiGained: BigNum;
  stonesGained: BigNum;
  herbsGained: BigNum;
  itemsKept: EquipmentItem[];
  itemsSalvaged: number;
  overflowDropsSalvaged?: number;
  salvageStones: BigNum;
  essenceGained?: BigNum;
  encounterSlipsGained?: number;
  expeditionsCompleted?: number;
  daoYunGained?: BigNum;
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
    | 'tribulation_storm'
    | 'player_recover'
    | 'combo_proc'
    | 'shield_break'
    | 'boss_trait_proc'
    | 'artifact_burst'
    | 'immortal_trigger'
    | 'encounter_ready'
    | 'finger_sword'
    | 'fever_erupt'
    | 'golden_orb_claim'
    | 'bounty_claim';
  targetSlot?: number;
  targetSlots?: number[];
  value?: number | BigNum;
  isCrit?: boolean;
  isProc?: boolean;
  x?: number;
  y?: number;
  itemId?: string;
  rarity?: RarityId;
  color?: string;
  label?: string;
}

export interface RuntimeState {
  playerHp: BigNum;
  playerShield: BigNum;
  playerAtkTimer: number;
  petAtkTimer: number;
  skillAutoCastTimer?: number;
  skillCooldowns: Record<SkillId, number>;
  enemies: EnemyState[];
  activeTowerStage: number | null;
  activeChallenge: ActiveChallengeState | null;
  recoveringTimer: number;
  floorTransitionTimer?: number;
  floorTransitionMode?: 'advance' | 'repeat' | 'wave' | 'leap';
  lastLeapDelta?: number;
  waveGeneration?: number; // 波次/试炼切换递增代次，彻底杜绝跨波次追击穿伤
  bossTimer: number;
  swordIntentStacks?: number; // 剑道星域「剑意」当前层数（0~10）
  waterSpringBuff?: boolean; // 水生木「灵泉加持」：下一次灵兽攻击伤害大幅提升
  fireShieldCd?: number; // 火生土「熔岩铸甲」内置冷却（0.6s）
  // V0.7 灵兽独立攻冷与流派状态机
  petAtkTimers?: Partial<Record<PetId, number>>;
  bloodFuryStacks?: number;
  bloodFuryTimer?: number;
  qilinBlessTimer?: number;
  guardEmpowerPending?: boolean;
  swordChainCount?: number;
  qinglianHitCount?: number;
  fourBeastsTimer?: number;
  myriadEchoCd?: number;
  lastCastSchool?: SkillSchool;
  stealthActive?: boolean;
  // V0.8 法宝真言与天道誓约运行期状态
  artifactKillCounter?: number;
  artifactBurstTimer?: number;
  immortalBodyCd?: number;
  immortalInvulnTimer?: number;
  shieldDevourTimer?: number;
  vowMirrorFloorTracker?: number;
  // V1.1 剑气天威、灵珠奇缘与宗门演武运行期状态
  feverGauge?: number;
  feverTimer?: number;
  feverIdleSec?: number;
  goldenOrb?: GoldenOrbState | null;
  goldenOrbCooldown?: number;
  sectSparCd?: number;
  lastSectSparMsg?: string | null;
  dpsWindowDamage: BigNum;
  dpsSample: BigNum;
  damageMeter?: DamageMeterState;
  logs: CombatLogEntry[];
  pendingOfflineReport: OfflineReport | null;
}
