import {
  ACHIEVEMENT_ORDER,
  evaluateAchievementsAndSkins,
  PLAYER_SKINS,
} from './achievements';
import { isValidDaoHeart, isValidLoadoutPreset } from './builds';
import {
  ACTIVE_SKILL_ORDER,
  BASE_BAG_CAPACITY,
  CLASSIC_REALM_LEVEL_CAP,
  ELEMENT_ROOT_ORDER,
  GEAR_SETS,
  GEAR_SET_ORDER,
  getMaxActivePets,
  getMaxEquippedSkills,
  INFINITE_UPGRADE_CAP,
  MAX_BAG_CAPACITY,
  PET_ORDER,
  SLOTS,
  STAT_LABELS,
} from './data';
import { createStarterWeapon } from './loot';
import { D, decFloor, decFromSaveValue, SAFE_STAT_CAP, safeDec, safeInt, safeNum } from './mathSafe';
import { decodeCompactSaveV6, encodeCompactSaveV6 } from './saveCodec';
import {
  computeTalentBonuses,
  findShortestPathToNode,
  getSpentTalentPoints,
  getTotalTalentPoints,
  PET_SLOT_KEYSTONE_IDS,
  pruneDisconnectedTalents,
  SKILL_SLOT_KEYSTONE_IDS,
} from './talents';
import type {
  ActiveSkillId,
  ActiveVowState,
  ArtifactInscriptionId,
  AutoSalvageConfig,
  BuildLoadoutSlot,
  CaveAbodeSave,
  DaoHeartId,
  ElementRootId,
  EquipSlot,
  ExpeditionSlotState,
  GearSetId,
  HeavenlyVowId,
  LoadoutPreset,
  NatalArtifactSave,
  PetId,
  PlayerSkinId,
  RarityId,
  SaveData,
  SectDiscipleId,
  SectLawId,
  SectSaveState,
  StatKey,
  StatModifier,
  TacticalElixirId,
  TempBuffState,
} from './types';
import {
  createDefaultCaveAbode,
  createDefaultNatalArtifact,
  createDefaultSectState,
  createInitialBounties,
  DEFAULT_SECT_NAME,
  ENCOUNTER_BY_ID,
  ENCOUNTER_INTERVAL_SEC,
  EXPEDITION_ZONES,
  getMaxArtifactInscriptions,
  getMaxEncounterSlips,
  getMaxExpeditionSlots,
  isValidCaveArrayFocus,
  isValidExpeditionZoneId,
  isValidHeavenlyVowId,
  isValidInscriptionId,
  isValidNatalArtifactId,
  isValidSectDoctrineId,
  isValidSectLawId,
  sanitizeBounties,
  SECT_DISCIPLE_ORDER,
  TACTICAL_ELIXIR_ORDER,
} from './worldSystems';

const STORAGE_KEY = 'moyu_xiuxian_save_v1';
let pendingStarRefundNoticePoints = 0;

/** 读取并清空最近一次旧档升级（v1~v5 -> v6 九环星图）触发的全额返点提示点数 */
export function consumeLastStarRefundNotice(): number {
  const pts = pendingStarRefundNoticePoints;
  pendingStarRefundNoticePoints = 0;
  return pts;
}

export function createInitialSave(): SaveData {
  const now = Date.now();
  const save: SaveData = {
    version: 6,
    daoName: '摸鱼散修',
    playerLevel: 1,
    tribulationStage: 0,
    highestTribulationStage: 0,
    qi: D(0),
    stones: D(50),
    herbs: D(6),
    bagCapacity: BASE_BAG_CAPACITY,
    totalKills: 0,
    totalBossKills: 0,
    totalSalvaged: 0,
    totalForged: 0,
    floor: 1,
    maxFloor: 1,
    wave: 1,
    autoAdvance: true,
    bossRush: false,
    autoBreakthrough: false,
    breakthroughFailStreak: 0,
    trialAutoRepeat: false,
    trialMode: 'auto_next',
    autoSalvageRarity: -1,
    autoSalvage: {
      enabled: false,
      maxRarity: 2,
      salvageLowerPower: false,
      keepSets: true,
      keepHigherPower: true,
      salvageReplacedOnEquip: true,
    },
    equipped: {
      weapon: createStarterWeapon(),
      armor: null,
      seal: null,
      jade: null,
      boots: null,
      artifact: null,
    },
    slotEnhance: {
      weapon: 0,
      armor: 0,
      seal: 0,
      jade: 0,
      boots: 0,
      artifact: 0,
    },
    bag: [],
    skills: {
      sword_slash: 1,
      sky_thunder: 0,
      lotus_guard: 0,
      flame_ring: 0,
      myriad_swords: 0,
      blood_blade: 0,
      frost_bind: 0,
      star_fall: 0,
      void_cleave: 0,
      nether_flames: 0,
      dao_aegis: 0,
      heaven_tribulation: 0,
      beast_roar: 0,
      primordial_slash: 0,
      spirit_focus: 1,
      pass_fortune_vein: 0,
      iron_body: 0,
      pass_aegis_wall: 0,
      pass_blade_edge: 0,
      pass_swift_wind: 0,
      pass_keen_eye: 0,
      pass_armor_pierce: 0,
      pass_zen_cd: 0,
      pass_lucky_star: 0,
      pass_final_dao: 0,
      tower_pass_fox: 0,
      tower_pass_flame: 0,
      tower_pass_sword: 0,
      tower_pass_soul: 0,
      tower_pass_thunder: 0,
      tower_pass_star: 0,
      tower_pass_dao: 0,
      hunt_pass_slayer: 0,
      hunt_pass_devour: 0,
    },
    equippedSkills: ['sword_slash'],
    roots: {
      metal: 0,
      wood: 0,
      water: 0,
      fire: 0,
      earth: 0,
    },
    mainRoot: 'metal',
    pets: {
      crane: 0,
      fox: 0,
      turtle: 0,
      dragon: 0,
      white_tiger: 0,
      qilin: 0,
      phoenix: 0,
      roc: 0,
      ice_phoenix: 0,
      chaos_beast: 0,
    },
    activePet: null,
    activePets: [],
    pills: {
      peiyuan: 0,
      juqi: 0,
      xisui: 0,
      wudao: 0,
      jiuzhuan: 0,
      hunyuan: 0,
      zixiao: 0,
      niepan: 0,
      taixu_pill: 0,
      hongmeng_pill: 0,
      taichu_dan: 0,
      dadao_dan: 0,
      hundun_yan: 0,
      wanjie_dan: 0,
    },
    bestiary: {},
    talentNodes: ['origin'],
    chaosInfusion: 0,
    forgeWishSet: null,
    migrationTalentBonus: 0,
    ascensionCount: 0,
    ascensionPoints: 0,
    ascensionBestFloor: 0,
    ascensionBracketUsed: 0,
    ascensionBracketFloor: 0,
    towerCleared: 0,
    herbCleared: 0,
    swordCleared: 0,
    huntCleared: 0,
    pityMid: 0,
    pityHigh: 0,
    soundEnabled: false,
    bgmEnabled: false,
    sfxVolume: 0.75,
    bgmVolume: 0.45,
    guideDismissed: false,
    totalReforged: 0,
    powerSaver: false,
    disableShake: false,
    disableFloatingText: false,
    disableBanners: false,
    activeSkin: 'default',
    unlockedSkins: ['default'],
    achievements: [],
    redeemedCodes: [],
    daoHeart: 'none',
    loadoutPreset: 'balanced',
    stealthSeconds: 0,
    stealthActions: 0,
    artifactEssence: D(0),
    natalArtifact: createDefaultNatalArtifact(),
    encounterSlips: 1,
    encounterTimerSec: 0,
    activeEncounterId: null,
    encounterHistory: [],
    totalEncounters: 0,
    tempBuffs: [],
    cave: createDefaultCaveAbode(),
    activeVow: null,
    completedVows: [],
    buildLoadouts: [null, null, null],
    activeBuildSlot: null,
    sect: createDefaultSectState(),
    numberFormat: 'zh',
    lastSavedAt: now,
    createdAt: now,
  };
  save.bounties = createInitialBounties(save);
  return save;
}

function sanitizeSave(raw: unknown): SaveData {
  const fresh = createInitialSave();
  if (!raw || typeof raw !== 'object') return fresh;
  const obj = raw as Record<string, unknown>;
  const rawVersion = Number(obj.version) || 1;
  const isLegacyV1 = rawVersion === 1;
  const needsSlotStarMigration = rawVersion < 4;
  const needsV5TalentComp = rawVersion < 5;
  const needsV6StarRefund = rawVersion < 6;

  const now = Date.now();
  const sanitizeItem = (it: SaveData['bag'][number] | null | undefined) => {
    if (!it || typeof it !== 'object') return null;
    if (typeof it.slot !== 'string' || !(it.slot in SLOTS)) return null;
    const slot = it.slot as EquipSlot;
    const rawId = typeof it.id === 'string' ? it.id.trim() : '';
    const id = rawId.length > 0 ? rawId : `eq_${slot}_${Math.random().toString(36).slice(2, 10)}`;
    const rawName = typeof it.name === 'string' ? it.name.trim() : '';
    const name = rawName.length > 0 ? rawName : SLOTS[slot].name;
    const setId: GearSetId | undefined =
      typeof it.setId === 'string' && it.setId in GEAR_SETS ? (it.setId as GearSetId) : undefined;
    const rawBase = it.baseMod && typeof it.baseMod === 'object' ? it.baseMod : undefined;
    const baseStat: StatKey =
      rawBase && typeof rawBase.stat === 'string' && rawBase.stat in STAT_LABELS
        ? (rawBase.stat as StatKey)
        : SLOTS[slot].primaryStat;
    const baseKind: StatModifier['kind'] = rawBase?.kind === 'pct' ? 'pct' : 'flat';
    const baseVal = safeNum(rawBase?.value, 1, SAFE_STAT_CAP);
    const cleanAffixes: StatModifier[] = Array.isArray(it.affixes)
      ? it.affixes
          .filter(
            (a): a is StatModifier =>
              Boolean(a) &&
              typeof a === 'object' &&
              typeof a.stat === 'string' &&
              a.stat in STAT_LABELS &&
              (a.kind === 'flat' || a.kind === 'pct') &&
              Number.isFinite(Number(a.value))
          )
          .map((a) => ({
            stat: a.stat,
            kind: a.kind,
            value: safeNum(a.value, 0, SAFE_STAT_CAP),
          }))
      : [];
    const rawObtained = Number(it.obtainedAt);
    const obtainedAt =
      Number.isFinite(rawObtained) && rawObtained > 0 ? Math.floor(rawObtained) : now;
    return {
      id,
      name,
      slot,
      rarity: safeInt(it.rarity, 0, 0, 11) as RarityId,
      itemLevel: safeInt(it.itemLevel, 1, 1, 1e9),
      ...(setId ? { setId } : {}),
      baseMod: { stat: baseStat, kind: baseKind, value: Math.max(1, baseVal) },
      affixes: cleanAffixes,
      power: safeNum(it.power, 1, SAFE_STAT_CAP),
      locked: isLegacyV1 ? false : Boolean(it.locked),
      obtainedAt,
    };
  };

  const rawBag = Array.isArray(obj.bag) ? (obj.bag as SaveData['bag']) : [];
  const migratedBag = rawBag
    .slice(0, MAX_BAG_CAPACITY)
    .map((it) => sanitizeItem(it))
    .filter((it): it is SaveData['bag'][number] => it !== null);

  const rawCap = Number(obj.bagCapacity);
  const computedCap =
    Number.isFinite(rawCap) && rawCap >= BASE_BAG_CAPACITY
      ? Math.min(MAX_BAG_CAPACITY, Math.floor(rawCap))
      : Math.min(MAX_BAG_CAPACITY, Math.max(BASE_BAG_CAPACITY, Math.ceil(migratedBag.length / 8) * 8));

  const mergedSkills: SaveData['skills'] = {
    ...fresh.skills,
    ...((obj.skills as Partial<SaveData['skills']>) ?? {}),
  };
  for (const k of Object.keys(mergedSkills) as Array<keyof SaveData['skills']>) {
    mergedSkills[k] = safeInt(mergedSkills[k], 0, 0, INFINITE_UPGRADE_CAP);
  }

  const rawPlayerLv = Number(obj.playerLevel);
  const legacyRealmTier = safeInt(obj.realmTier, 0, 0, 1e9);
  const playerLevel =
    Number.isFinite(rawPlayerLv) && rawPlayerLv >= 1
      ? safeInt(rawPlayerLv, 1, 1, 1e9)
      : Math.max(1, safeInt(legacyRealmTier * 5 + 1, 1, 1, 1e9));
  // 与每 100 级一次阶段渡劫对齐（0~99 => 0, 100~199 => 1, ..., 8100+ => 81）
  const maxTribStage = Math.floor(CLASSIC_REALM_LEVEL_CAP / 100);
  const tribulationStage = Math.min(maxTribStage, Math.floor(playerLevel / 100));
  const ascensionCount = safeInt(obj.ascensionCount, 0, 0, 1e9);
  let ascensionPoints = safeInt(obj.ascensionPoints, 0, 0, 1e12);
  const ascensionBestFloor = safeInt(obj.ascensionBestFloor, 0, 0, 1e9);
  const towerCleared = safeInt(obj.towerCleared, 0, 0, 1e9);
  const herbCleared = safeInt(obj.herbCleared, 0, 0, 1e9);
  const swordCleared = safeInt(obj.swordCleared, 0, 0, 1e9);
  const huntCleared = safeInt(obj.huntCleared, 0, 0, 1e9);
  const rawMaxFloor = Math.max(
    safeInt(obj.maxFloor, 1, 1, 1e9),
    safeInt(obj.floor, 1, 1, 1e9)
  );
  let migrationTalentBonus = safeInt(obj.migrationTalentBonus, 0, 0, 1e12);

  // v4→v5 旧档一次性星图道果补偿：按历史最高层数与历练进度补发等值飞升道果，解决旧档切入“仅兵解获取”后星图点数归零的问题
  if (
    needsV5TalentComp &&
    (rawMaxFloor >= 30 ||
      playerLevel >= 50 ||
      towerCleared + herbCleared + swordCleared + huntCleared > 0)
  ) {
    const legacyFloorPts = Math.floor(Math.pow(Math.max(1, rawMaxFloor) / 14, 0.88) * 6.5) + 10;
    const legacyTrialPts = (towerCleared + herbCleared + swordCleared + huntCleared) * 2;
    const targetLegacyPts = legacyFloorPts + legacyTrialPts;
    if (ascensionPoints < targetLegacyPts) {
      ascensionPoints = targetLegacyPts;
    }
  }

  const mergedPets: SaveData['pets'] = {
    ...fresh.pets,
    ...((obj.pets as Partial<SaveData['pets']>) ?? {}),
  };
  for (const k of Object.keys(mergedPets) as Array<keyof SaveData['pets']>) {
    mergedPets[k] = safeInt(mergedPets[k], 0, 0, INFINITE_UPGRADE_CAP);
  }

  // 先识别旧档已有效装配的神通与灵兽列表（用于判断是否已解锁额外槽位）
  const validActiveSet = new Set<string>(ACTIVE_SKILL_ORDER);
  const rawEqCandidates: ActiveSkillId[] = Array.isArray(obj.equippedSkills)
    ? (obj.equippedSkills as ActiveSkillId[])
    : ACTIVE_SKILL_ORDER.filter((id) => (mergedSkills[id] ?? 0) > 0);
  const dedupValidEqSkills: ActiveSkillId[] = [];
  for (const id of rawEqCandidates) {
    if (validActiveSet.has(id) && (mergedSkills[id] ?? 0) > 0 && !dedupValidEqSkills.includes(id)) {
      dedupValidEqSkills.push(id);
    }
  }

  const validPetSet = new Set<string>(PET_ORDER);
  const rawActivePetCandidates: PetId[] = Array.isArray(obj.activePets)
    ? (obj.activePets as PetId[])
    : typeof obj.activePet === 'string' && validPetSet.has(obj.activePet)
      ? [obj.activePet as PetId]
      : [];
  const dedupValidActivePets: PetId[] = [];
  for (const pid of rawActivePetCandidates) {
    if (validPetSet.has(pid) && (mergedPets[pid] ?? 0) > 0 && !dedupValidActivePets.includes(pid)) {
      dedupValidActivePets.push(pid);
    }
  }

  // 清洗已点星图节点（永远保留 origin，并自动修剪星图精简后不再与原点连通的孤立旧点，不倒扣总道果）
  const rawTalents = Array.isArray(obj.talentNodes) ? (obj.talentNodes as string[]) : ['origin'];
  let talentSet = new Set<string>(pruneDisconnectedTalents(rawTalents));

  const makeBudgetProbe = (nodes: string[], migBonus: number): SaveData => ({
    ...fresh,
    playerLevel,
    tribulationStage,
    highestTribulationStage: Math.max(
      tribulationStage,
      safeInt(obj.highestTribulationStage, tribulationStage, 0, 1e6)
    ),
    ascensionCount,
    ascensionPoints,
    ascensionBestFloor,
    ascensionBracketUsed: safeInt(obj.ascensionBracketUsed, 0, 0, 10),
    ascensionBracketFloor: safeInt(obj.ascensionBracketFloor, ascensionBestFloor, 0, 1e9),
    towerCleared,
    herbCleared,
    swordCleared,
    huntCleared,
    migrationTalentBonus: migBonus,
    talentNodes: nodes,
  });

  // 梯度星图改版兼容：若迁移前已点总消耗已超出总可用点数，先洗点保留全部点数重配
  if (
    getSpentTalentPoints(makeBudgetProbe(Array.from(talentSet), migrationTalentBonus)) >
    getTotalTalentPoints(makeBudgetProbe(Array.from(talentSet), migrationTalentBonus))
  ) {
    talentSet = new Set<string>(['origin']);
  }

  // v3→v4 旧档槽位星图化一次性迁移：保留旧档已解锁的额外主动神通槽/灵兽位，沿最短路径点亮对应星图基石
  if (needsSlotStarMigration) {
    const legacySkillExtra = Math.min(
      SKILL_SLOT_KEYSTONE_IDS.length,
      Math.max(
        (playerLevel >= 300 ? 1 : 0) + (huntCleared >= 6 ? 1 : 0),
        Math.max(0, dedupValidEqSkills.length - 4)
      )
    );
    const legacyPetExtra = Math.min(
      PET_SLOT_KEYSTONE_IDS.length,
      Math.max(playerLevel >= 600 ? 1 : 0, Math.max(0, dedupValidActivePets.length - 1))
    );

    const curBonus = computeTalentBonuses({ ...fresh, talentNodes: Array.from(talentSet) });
    let needSkillKeys = Math.max(0, legacySkillExtra - curBonus.maxSkillsBonus);
    for (const keyId of SKILL_SLOT_KEYSTONE_IDS) {
      if (needSkillKeys <= 0) break;
      if (talentSet.has(keyId)) continue;
      const path = findShortestPathToNode(talentSet, keyId);
      if (path) {
        for (const nid of path) talentSet.add(nid);
        needSkillKeys -= 1;
      }
    }

    let needPetKeys = Math.max(0, legacyPetExtra - curBonus.maxPetsBonus);
    for (const keyId of PET_SLOT_KEYSTONE_IDS) {
      if (needPetKeys <= 0) break;
      if (talentSet.has(keyId)) continue;
      const path = findShortestPathToNode(talentSet, keyId);
      if (path) {
        for (const nid of path) talentSet.add(nid);
        needPetKeys -= 1;
      }
    }

    // 优先消耗玩家当前未花掉的道果点；若不够则补足差额，不洗点也不倒扣原有加点
    const probeAfter = makeBudgetProbe(Array.from(talentSet), migrationTalentBonus);
    const spentAfter = getSpentTalentPoints(probeAfter);
    const totalBefore = getTotalTalentPoints(probeAfter);
    if (spentAfter > totalBefore) {
      migrationTalentBonus += spentAfter - totalBefore;
    }
  }

  let rawChaosInfusion = safeInt(obj.chaosInfusion, 0, 0, 100000);

  // v1~v5 旧版星图 -> v6 九环千星星图：全额返还已消耗的星图与混沌道果点数，由玩家按新星图重新规划
  if (needsV6StarRefund && (talentSet.size > 1 || rawChaosInfusion > 0)) {
    talentSet = new Set<string>(['origin']);
    rawChaosInfusion = 0;
    const refundedTotal = getTotalTalentPoints(
      makeBudgetProbe(['origin'], migrationTalentBonus)
    );
    if (refundedTotal > 0) {
      pendingStarRefundNoticePoints = refundedTotal;
    }
  }

  const talentNodes = Array.from(talentSet);
  const talentPreview = computeTalentBonuses({ ...fresh, talentNodes });
  const maxSkillSlots = getMaxEquippedSkills(talentPreview.maxSkillsBonus);
  const maxPets = getMaxActivePets(talentPreview.maxPetsBonus);

  const equippedSkills: ActiveSkillId[] = dedupValidEqSkills.slice(0, maxSkillSlots);
  if (equippedSkills.length === 0 && mergedSkills.sword_slash > 0) {
    equippedSkills.push('sword_slash');
  }

  const activePets: PetId[] = dedupValidActivePets.slice(0, maxPets);

  // 清洗妖兽图鉴击杀记录
  const bestiary: Record<string, number> = {};
  if (obj.bestiary && typeof obj.bestiary === 'object') {
    for (const [k, v] of Object.entries(obj.bestiary as Record<string, unknown>)) {
      const cnt = safeInt(v, 0, 0, 1e12);
      if (cnt > 0) {
        bestiary[k] = cnt;
      }
    }
  }

  // 清洗自动炼化多条件配置（兼容旧版 autoSalvageRarity）
  const rawLegacySal = Number(obj.autoSalvageRarity);
  const rawSalCfg = obj.autoSalvage as Partial<AutoSalvageConfig> | undefined;
  let autoSalvage: AutoSalvageConfig;
  if (rawSalCfg && typeof rawSalCfg === 'object') {
    const rawR = Math.floor(Number(rawSalCfg.maxRarity));
    const maxRarity = (
      Number.isFinite(rawR) ? Math.max(-1, Math.min(11, rawR)) : 2
    ) as AutoSalvageConfig['maxRarity'];
    autoSalvage = {
      enabled: Boolean(rawSalCfg.enabled),
      maxRarity,
      salvageLowerPower: Boolean(rawSalCfg.salvageLowerPower),
      keepSets: rawSalCfg.keepSets !== undefined ? Boolean(rawSalCfg.keepSets) : true,
      keepHigherPower:
        rawSalCfg.keepHigherPower !== undefined ? Boolean(rawSalCfg.keepHigherPower) : true,
      salvageReplacedOnEquip:
        rawSalCfg.salvageReplacedOnEquip !== undefined
          ? Boolean(rawSalCfg.salvageReplacedOnEquip)
          : true,
    };
  } else if (Number.isFinite(rawLegacySal) && rawLegacySal >= 0) {
    autoSalvage = {
      enabled: true,
      maxRarity: Math.max(0, Math.min(11, Math.floor(rawLegacySal))) as RarityId,
      salvageLowerPower: false,
      keepSets: true,
      keepHigherPower: true,
      salvageReplacedOnEquip: true,
    };
  } else {
    autoSalvage = { ...fresh.autoSalvage };
  }

  const rawTrialMode = obj.trialMode;
  const trialMode: SaveData['trialMode'] =
    rawTrialMode === 'single' || rawTrialMode === 'auto_next' || rawTrialMode === 'auto_repeat'
      ? rawTrialMode
      : 'auto_next';

  const rawWish = obj.forgeWishSet;
  const forgeWishSet =
    typeof rawWish === 'string' && (GEAR_SET_ORDER as readonly string[]).includes(rawWish)
      ? (rawWish as SaveData['forgeWishSet'])
      : null;

  const rawEqObj = (obj.equipped as Partial<SaveData['equipped']>) ?? {};
  const sanitizeEquippedSlot = (
    slot: EquipSlot,
    rawItem: SaveData['bag'][number] | null | undefined
  ) => {
    const clean = sanitizeItem(rawItem);
    return clean && clean.slot === slot ? clean : null;
  };
  const cleanEquipped: SaveData['equipped'] = {
    weapon: sanitizeEquippedSlot('weapon', 'weapon' in rawEqObj ? rawEqObj.weapon : fresh.equipped.weapon),
    armor: sanitizeEquippedSlot('armor', rawEqObj.armor),
    seal: sanitizeEquippedSlot('seal', rawEqObj.seal),
    jade: sanitizeEquippedSlot('jade', rawEqObj.jade),
    boots: sanitizeEquippedSlot('boots', rawEqObj.boots),
    artifact: sanitizeEquippedSlot('artifact', rawEqObj.artifact),
  };

  const cleanSlotEnhance: SaveData['slotEnhance'] = {
    ...fresh.slotEnhance,
    ...((obj.slotEnhance as Partial<SaveData['slotEnhance']>) ?? {}),
  };
  for (const k of Object.keys(cleanSlotEnhance) as Array<keyof SaveData['slotEnhance']>) {
    cleanSlotEnhance[k] = safeInt(cleanSlotEnhance[k], 0, 0, INFINITE_UPGRADE_CAP);
  }

  const cleanRoots: SaveData['roots'] = {
    ...fresh.roots,
    ...((obj.roots as Partial<SaveData['roots']>) ?? {}),
  };
  for (const k of Object.keys(cleanRoots) as Array<keyof SaveData['roots']>) {
    cleanRoots[k] = safeInt(cleanRoots[k], 0, 0, INFINITE_UPGRADE_CAP);
  }

  const cleanPills: SaveData['pills'] = {
    ...fresh.pills,
    ...((obj.pills as Partial<SaveData['pills']>) ?? {}),
  };
  for (const k of Object.keys(cleanPills) as Array<keyof SaveData['pills']>) {
    cleanPills[k] = safeInt(cleanPills[k], 0, 0, INFINITE_UPGRADE_CAP);
  }

  const rawActiveSkin = obj.activeSkin;
  const activeSkin: PlayerSkinId =
    typeof rawActiveSkin === 'string' && rawActiveSkin in PLAYER_SKINS
      ? (rawActiveSkin as PlayerSkinId)
      : 'default';

  const unlockedSkinSet = new Set<PlayerSkinId>(['default']);
  if (Array.isArray(obj.unlockedSkins)) {
    for (const s of obj.unlockedSkins) {
      if (typeof s === 'string' && s in PLAYER_SKINS) {
        unlockedSkinSet.add(s as PlayerSkinId);
      }
    }
  }
  const unlockedSkins = Array.from(unlockedSkinSet);

  const validAchSet = new Set<string>(ACHIEVEMENT_ORDER);
  const achSet = new Set<string>();
  if (Array.isArray(obj.achievements)) {
    for (const a of obj.achievements) {
      if (typeof a === 'string' && validAchSet.has(a)) {
        achSet.add(a);
      }
    }
  }
  const achievements = Array.from(achSet);

  const redeemedSet = new Set<string>();
  if (Array.isArray(obj.redeemedCodes)) {
    for (const c of obj.redeemedCodes) {
      if (typeof c === 'string') {
        const norm = c.trim().toUpperCase().slice(0, 32);
        if (norm) redeemedSet.add(norm);
      }
    }
  }
  const redeemedCodes = Array.from(redeemedSet);

  const daoHeart: DaoHeartId = isValidDaoHeart(obj.daoHeart) ? obj.daoHeart : 'none';
  const loadoutPreset: LoadoutPreset = isValidLoadoutPreset(obj.loadoutPreset)
    ? obj.loadoutPreset
    : 'balanced';
  const stealthSeconds = safeInt(obj.stealthSeconds, 0, 0, 1e12);
  const stealthActions = safeInt(obj.stealthActions, 0, 0, 1e12);

  // V0.8 世界体系字段清洗（100% 向后兼容旧存档）
  const completedVowSet = new Set<HeavenlyVowId>();
  if (Array.isArray(obj.completedVows)) {
    for (const vid of obj.completedVows) {
      if (isValidHeavenlyVowId(vid)) completedVowSet.add(vid);
    }
  }
  const completedVows = Array.from(completedVowSet);

  let activeVow: ActiveVowState | null = null;
  if (obj.activeVow && typeof obj.activeVow === 'object') {
    const rv = obj.activeVow as Partial<ActiveVowState>;
    if (isValidHeavenlyVowId(rv.id)) {
      const targetFloor = safeInt(rv.targetFloor, 60, 1, 1e9);
      const rawStart = Number(rv.startedAt);
      const startedAt =
        Number.isFinite(rawStart) && rawStart > 0 ? Math.min(Math.floor(rawStart), now) : now;
      activeVow = { id: rv.id, targetFloor, startedAt };
    }
  }

  const defaultArt = createDefaultNatalArtifact();
  const rawArt =
    obj.natalArtifact && typeof obj.natalArtifact === 'object'
      ? (obj.natalArtifact as Partial<NatalArtifactSave>)
      : undefined;
  const artId = isValidNatalArtifactId(rawArt?.id) ? rawArt.id : defaultArt.id;
  const artLevel = safeInt(rawArt?.level, 0, 0, INFINITE_UPGRADE_CAP);
  const unlockedInscSet = new Set<ArtifactInscriptionId>();
  if (Array.isArray(rawArt?.unlockedInscriptions)) {
    for (const id of rawArt.unlockedInscriptions) {
      if (isValidInscriptionId(id)) unlockedInscSet.add(id);
    }
  }
  const equippedInscList: ArtifactInscriptionId[] = [];
  if (Array.isArray(rawArt?.inscriptions)) {
    for (const id of rawArt.inscriptions) {
      if (isValidInscriptionId(id) && unlockedInscSet.has(id) && !equippedInscList.includes(id)) {
        equippedInscList.push(id);
      }
    }
  }
  const maxArtInsc = getMaxArtifactInscriptions({
    ...fresh,
    natalArtifact: {
      id: artId,
      level: artLevel,
      inscriptions: [],
      unlockedInscriptions: Array.from(unlockedInscSet),
    },
    completedVows,
  });
  const natalArtifact: NatalArtifactSave = {
    id: artId,
    level: artLevel,
    inscriptions: equippedInscList.slice(0, maxArtInsc),
    unlockedInscriptions: Array.from(unlockedInscSet),
  };

  const defaultCave = createDefaultCaveAbode();
  const rawCave =
    obj.cave && typeof obj.cave === 'object' ? (obj.cave as Partial<CaveAbodeSave>) : undefined;
  const veinLevel = safeInt(rawCave?.veinLevel, 0, 0, INFINITE_UPGRADE_CAP);
  const arrayFocus = isValidCaveArrayFocus(rawCave?.arrayFocus)
    ? rawCave.arrayFocus
    : defaultCave.arrayFocus;
  const cleanElixirs: Record<TacticalElixirId, number> = { ...defaultCave.elixirs };
  const rawElixirs = rawCave?.elixirs as Partial<Record<TacticalElixirId, unknown>> | undefined;
  for (const eid of TACTICAL_ELIXIR_ORDER) {
    cleanElixirs[eid] = safeInt(rawElixirs?.[eid], 0, 0, 999999);
  }
  const cleanAutoElixirs: Record<TacticalElixirId, boolean> = { ...defaultCave.autoElixirs };
  const rawAutoElixirs = rawCave?.autoElixirs as Partial<Record<TacticalElixirId, unknown>> | undefined;
  for (const eid of TACTICAL_ELIXIR_ORDER) {
    cleanAutoElixirs[eid] = Boolean(rawAutoElixirs?.[eid]);
  }
  const maxExpSlots = getMaxExpeditionSlots({
    ...fresh,
    cave: { ...defaultCave, veinLevel },
    completedVows,
  });
  const activePetSet = new Set<PetId>(activePets);
  const usedExpPetSet = new Set<PetId>();
  const cleanExpeditions: ExpeditionSlotState[] = [];
  if (Array.isArray(rawCave?.expeditions)) {
    for (const rawEx of rawCave.expeditions) {
      if (!rawEx || typeof rawEx !== 'object') continue;
      const ex = rawEx as Partial<ExpeditionSlotState>;
      if (!isValidExpeditionZoneId(ex.zoneId)) continue;
      if (typeof ex.petId !== 'string' || !validPetSet.has(ex.petId)) continue;
      const pid = ex.petId as PetId;
      if ((mergedPets[pid] ?? 0) <= 0 || activePetSet.has(pid) || usedExpPetSet.has(pid)) continue;
      const zoneDef = EXPEDITION_ZONES[ex.zoneId];
      const rawStart = Number(ex.startedAt);
      const startedAt =
        Number.isFinite(rawStart) && rawStart > 0 ? Math.min(Math.floor(rawStart), now) : now;
      const durationSec = safeInt(ex.durationSec, zoneDef.durationSec, 10, 86400);
      usedExpPetSet.add(pid);
      cleanExpeditions.push({ zoneId: ex.zoneId, petId: pid, startedAt, durationSec });
      if (cleanExpeditions.length >= maxExpSlots) break;
    }
  }
  const cave: CaveAbodeSave = {
    veinLevel,
    arrayFocus,
    elixirs: cleanElixirs,
    autoElixirs: cleanAutoElixirs,
    expeditions: cleanExpeditions,
  };

  const maxSlips = getMaxEncounterSlips({ ...fresh, completedVows });
  // 老存档首次升级至 V0.8 自动获赠 1 枚奇遇玉简，上线即可体验梦境奇遇
  const encounterSlips =
    obj.encounterSlips === undefined ? 1 : safeInt(obj.encounterSlips, 0, 0, maxSlips);
  const encounterTimerSec = safeNum(obj.encounterTimerSec, 0, ENCOUNTER_INTERVAL_SEC);
  const rawActiveEnc = obj.activeEncounterId;
  const activeEncounterId =
    typeof rawActiveEnc === 'string' && rawActiveEnc in ENCOUNTER_BY_ID ? rawActiveEnc : null;
  const encHistorySet = new Set<string>();
  if (Array.isArray(obj.encounterHistory)) {
    for (const flag of obj.encounterHistory) {
      if (typeof flag === 'string') {
        const clean = flag.trim().slice(0, 64);
        if (clean) encHistorySet.add(clean);
      }
      if (encHistorySet.size >= 200) break;
    }
  }
  const encounterHistory = Array.from(encHistorySet);
  const totalEncounters = safeInt(obj.totalEncounters, 0, 0, 1e12);

  const cleanTempBuffs: TempBuffState[] = [];
  if (Array.isArray(obj.tempBuffs)) {
    for (const rawB of obj.tempBuffs) {
      if (!rawB || typeof rawB !== 'object') continue;
      const b = rawB as Partial<TempBuffState>;
      const bid = typeof b.id === 'string' ? b.id.trim().slice(0, 48) : '';
      const label = typeof b.label === 'string' ? b.label.trim().slice(0, 24) : '';
      const color = typeof b.color === 'string' && b.color.trim() ? b.color.trim().slice(0, 24) : '#68f0cf';
      const remainingSec = safeNum(b.remainingSec, 0, 86400);
      if (!bid || !label || remainingSec <= 0) continue;
      const item: TempBuffState = { id: bid, label, color, remainingSec };
      if (Number.isFinite(Number(b.dmgPct)) && Number(b.dmgPct) > 0) item.dmgPct = safeNum(b.dmgPct, 0, 20);
      if (Number.isFinite(Number(b.atkSpeedPct)) && Number(b.atkSpeedPct) > 0) item.atkSpeedPct = safeNum(b.atkSpeedPct, 0, 5);
      if (Number.isFinite(Number(b.critBonus)) && Number(b.critBonus) > 0) item.critBonus = safeNum(b.critBonus, 0, 2);
      if (Number.isFinite(Number(b.dmgReduceBonus)) && Number(b.dmgReduceBonus) > 0) item.dmgReduceBonus = safeNum(b.dmgReduceBonus, 0, 0.8);
      if (Number.isFinite(Number(b.qiMultAdd)) && Number(b.qiMultAdd) > 0) item.qiMultAdd = safeNum(b.qiMultAdd, 0, 20);
      if (Number.isFinite(Number(b.herbMultAdd)) && Number(b.herbMultAdd) > 0) item.herbMultAdd = safeNum(b.herbMultAdd, 0, 20);
      if (Number.isFinite(Number(b.dropLuckAdd)) && Number(b.dropLuckAdd) > 0) item.dropLuckAdd = safeNum(b.dropLuckAdd, 0, 20);
      if (Number.isFinite(Number(b.stoneMultAdd)) && Number(b.stoneMultAdd) > 0) item.stoneMultAdd = safeNum(b.stoneMultAdd, 0, 20);
      if (Number.isFinite(Number(b.tribulationRateBonus)) && Number(b.tribulationRateBonus) > 0) item.tribulationRateBonus = safeNum(b.tribulationRateBonus, 0, 1);
      cleanTempBuffs.push(item);
      if (cleanTempBuffs.length >= 16) break;
    }
  }

  const defaultLoadoutSlotNames = [
    '方案一·冲层爆发',
    '方案二·破盾攻坚',
    '方案三·挂机刷宝',
  ] as const;
  const validRootSet = new Set<string>(ELEMENT_ROOT_ORDER);
  const rawLoadouts = Array.isArray(obj.buildLoadouts) ? obj.buildLoadouts : [];
  const buildLoadouts: Array<BuildLoadoutSlot | null> = [0, 1, 2].map((idx) => {
    const rawSlot = rawLoadouts[idx];
    if (!rawSlot || typeof rawSlot !== 'object') return null;
    const s = rawSlot as Partial<BuildLoadoutSlot>;
    const rawName = typeof s.name === 'string' ? s.name.trim().slice(0, 12) : '';
    const slotSkills: ActiveSkillId[] = [];
    if (Array.isArray(s.equippedSkills)) {
      for (const id of s.equippedSkills) {
        if (typeof id === 'string' && validActiveSet.has(id) && !slotSkills.includes(id as ActiveSkillId)) {
          slotSkills.push(id as ActiveSkillId);
        }
      }
    }
    const slotPets: PetId[] = [];
    if (Array.isArray(s.activePets)) {
      for (const pid of s.activePets) {
        if (typeof pid === 'string' && validPetSet.has(pid) && !slotPets.includes(pid as PetId)) {
          slotPets.push(pid as PetId);
        }
      }
    }
    const slotInscriptions: ArtifactInscriptionId[] = [];
    if (Array.isArray(s.inscriptions)) {
      for (const iid of s.inscriptions) {
        if (isValidInscriptionId(iid) && !slotInscriptions.includes(iid)) {
          slotInscriptions.push(iid);
        }
      }
    }
    const rawSavedAt = Number(s.savedAt);
    const savedAt =
      Number.isFinite(rawSavedAt) && rawSavedAt > 0 ? Math.min(Math.floor(rawSavedAt), now) : now;
    return {
      name: rawName || defaultLoadoutSlotNames[idx],
      daoHeart: isValidDaoHeart(s.daoHeart) ? s.daoHeart : 'none',
      equippedSkills: slotSkills,
      activePets: slotPets,
      mainRoot:
        typeof s.mainRoot === 'string' && validRootSet.has(s.mainRoot)
          ? (s.mainRoot as ElementRootId)
          : 'metal',
      loadoutPreset: isValidLoadoutPreset(s.loadoutPreset) ? s.loadoutPreset : 'balanced',
      natalArtifactId: isValidNatalArtifactId(s.natalArtifactId)
        ? s.natalArtifactId
        : defaultArt.id,
      inscriptions: slotInscriptions,
      caveArrayFocus: isValidCaveArrayFocus(s.caveArrayFocus)
        ? s.caveArrayFocus
        : defaultCave.arrayFocus,
      savedAt,
    };
  });
  const rawActiveBuildSlot = obj.activeBuildSlot;
  const activeBuildSlot: number | null =
    typeof rawActiveBuildSlot === 'number' &&
    Number.isInteger(rawActiveBuildSlot) &&
    rawActiveBuildSlot >= 0 &&
    rawActiveBuildSlot <= 2 &&
    buildLoadouts[rawActiveBuildSlot] !== null
      ? rawActiveBuildSlot
      : null;

  // V1.0 开宗立派字段清洗（100% 向后兼容旧存档）
  const defaultSect = createDefaultSectState();
  const rawSect =
    obj.sect && typeof obj.sect === 'object' ? (obj.sect as Partial<SectSaveState>) : undefined;
  const sectFounded = Boolean(rawSect?.founded);
  const rawSectName = typeof rawSect?.name === 'string' ? rawSect.name.trim().slice(0, 12) : '';
  const sectName = rawSectName.length > 0 ? rawSectName : DEFAULT_SECT_NAME;
  const sectDoctrine = isValidSectDoctrineId(rawSect?.doctrine)
    ? rawSect.doctrine
    : defaultSect.doctrine;
  const sectDaoYun = decFloor(decFromSaveValue(rawSect?.daoYun, 0));
  const cleanDisciples = { ...defaultSect.disciples };
  const rawDisciples = rawSect?.disciples as Partial<Record<SectDiscipleId, unknown>> | undefined;
  for (const did of SECT_DISCIPLE_ORDER) {
    cleanDisciples[did] = safeInt(rawDisciples?.[did], 0, 0, INFINITE_UPGRADE_CAP);
  }
  const sectLawSet = new Set<SectLawId>();
  if (Array.isArray(rawSect?.laws)) {
    for (const lid of rawSect.laws) {
      if (isValidSectLawId(lid)) sectLawSet.add(lid);
    }
  }
  const sectLaws = Array.from(sectLawSet);
  const rawSubArt = rawSect?.subArtifactId;
  const subArtifactId =
    sectFounded &&
    sectLaws.includes('dual_artifact') &&
    isValidNatalArtifactId(rawSubArt) &&
    rawSubArt !== natalArtifact.id
      ? rawSubArt
      : null;
  const sect: SectSaveState = {
    founded: sectFounded,
    name: sectName,
    doctrine: sectDoctrine,
    daoYun: sectDaoYun,
    disciples: cleanDisciples,
    laws: sectLaws,
    subArtifactId,
  };

  const rawDaoName = typeof obj.daoName === 'string' ? obj.daoName.trim().slice(0, 10) : '';
  const daoName = rawDaoName.length > 0 ? rawDaoName : fresh.daoName;
  const sanitizeVolume = (val: unknown, fallback: number): number => {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  };
  const sfxVolume = sanitizeVolume(obj.sfxVolume, 0.75);
  const bgmVolume = sanitizeVolume(obj.bgmVolume, 0.45);
  const rawCreatedAt = Number(obj.createdAt);
  const createdAt =
    Number.isFinite(rawCreatedAt) && rawCreatedAt > 0 ? Math.min(Math.floor(rawCreatedAt), now) : now;

  const merged: SaveData = {
    ...fresh,
    ...(obj as Partial<SaveData>),
    version: 6,
    daoName,
    playerLevel,
    tribulationStage,
    highestTribulationStage: Math.max(
      tribulationStage,
      safeInt(obj.highestTribulationStage, tribulationStage, 0, 1e6)
    ),
    bagCapacity: computedCap,
    autoAdvance: obj.autoAdvance !== undefined ? Boolean(obj.autoAdvance) : fresh.autoAdvance,
    bossRush: Boolean(obj.bossRush),
    autoBreakthrough: Boolean(obj.autoBreakthrough),
    trialAutoRepeat: trialMode === 'auto_repeat',
    trialMode,
    autoSalvage,
    autoSalvageRarity: autoSalvage.enabled ? autoSalvage.maxRarity : -1,
    equipped: cleanEquipped,
    slotEnhance: cleanSlotEnhance,
    skills: mergedSkills,
    equippedSkills,
    roots: cleanRoots,
    pets: mergedPets,
    activePets,
    activePet: activePets[0] ?? null,
    pills: cleanPills,
    bestiary,
    talentNodes,
    chaosInfusion: rawChaosInfusion,
    forgeWishSet,
    migrationTalentBonus,
    ascensionCount,
    ascensionPoints,
    ascensionBestFloor,
    ascensionBracketUsed: safeInt(obj.ascensionBracketUsed, 0, 0, 10),
    ascensionBracketFloor: safeInt(obj.ascensionBracketFloor, ascensionBestFloor, 0, 1e9),
    towerCleared,
    herbCleared,
    swordCleared,
    huntCleared,
    bag: migratedBag,
    breakthroughFailStreak: safeInt(obj.breakthroughFailStreak, 0, 0, 1e6),
    pityMid: safeInt(obj.pityMid ?? obj.pityEpic, 0, 0, 1e6),
    pityHigh: safeInt(obj.pityHigh ?? obj.pityLegend, 0, 0, 1e6),
    soundEnabled: Boolean(obj.soundEnabled),
    bgmEnabled: Boolean(obj.bgmEnabled),
    sfxVolume,
    bgmVolume,
    guideDismissed: Boolean(obj.guideDismissed),
    totalReforged: safeInt(obj.totalReforged, 0, 0, 1e14),
    powerSaver: Boolean(obj.powerSaver),
    disableShake: Boolean(obj.disableShake),
    disableFloatingText: Boolean(obj.disableFloatingText),
    disableBanners: Boolean(obj.disableBanners),
    activeSkin,
    unlockedSkins,
    achievements,
    redeemedCodes,
    daoHeart,
    loadoutPreset,
    stealthSeconds,
    stealthActions,
    artifactEssence: decFloor(decFromSaveValue(obj.artifactEssence, 0)),
    natalArtifact,
    encounterSlips,
    encounterTimerSec,
    activeEncounterId,
    encounterHistory,
    totalEncounters,
    tempBuffs: cleanTempBuffs,
    cave,
    activeVow,
    completedVows,
    buildLoadouts,
    activeBuildSlot,
    sect,
    createdAt,
  };

  merged.floor = safeInt(merged.floor, 1, 1, 1e9);
  merged.maxFloor = Math.max(merged.floor, safeInt(merged.maxFloor, 1, 1, 1e9));
  merged.wave = safeInt(merged.wave, 1, 1, 5);
  merged.totalKills = safeInt(merged.totalKills, 0, 0, 1e14);
  merged.totalBossKills = safeInt(merged.totalBossKills, 0, 0, 1e14);
  merged.totalSalvaged = safeInt(merged.totalSalvaged, 0, 0, 1e14);
  merged.totalForged = safeInt(merged.totalForged, 0, 0, 1e14);

  // 兜底校验：确保已消耗点数（星点 + 混沌道果）绝不超总可用点数
  if (getSpentTalentPoints(merged) > getTotalTalentPoints(merged)) {
    merged.chaosInfusion = 0;
  }
  if (getSpentTalentPoints(merged) > getTotalTalentPoints(merged)) {
    merged.talentNodes = ['origin'];
    const baseMaxPets = getMaxActivePets(0);
    if (merged.activePets.length > baseMaxPets) {
      merged.activePets = merged.activePets.slice(0, baseMaxPets);
      merged.activePet = merged.activePets[0] ?? null;
    }
    const baseMaxSkills = getMaxEquippedSkills(0);
    if (merged.equippedSkills.length > baseMaxSkills) {
      merged.equippedSkills = merged.equippedSkills.slice(0, baseMaxSkills);
    }
  }
  merged.qi = decFromSaveValue(obj.qi, 0);
  merged.stones = decFloor(decFromSaveValue(obj.stones, 50));
  merged.herbs = decFloor(decFromSaveValue(obj.herbs ?? fresh.herbs, 6));
  const rawMainRoot = obj.mainRoot;
  merged.mainRoot =
    rawMainRoot === 'metal' ||
    rawMainRoot === 'wood' ||
    rawMainRoot === 'water' ||
    rawMainRoot === 'fire' ||
    rawMainRoot === 'earth'
      ? rawMainRoot
      : 'metal';
  merged.numberFormat =
    obj.numberFormat === 'en' || obj.numberFormat === 'sci' || obj.numberFormat === 'zh'
      ? obj.numberFormat
      : 'zh';
  const rawLastSaved = Number(merged.lastSavedAt);
  // 防系统时钟倒拨导致 lastSavedAt 晚于当前时间而长期无法结算离线
  merged.lastSavedAt =
    Number.isFinite(rawLastSaved) && rawLastSaved > 0 ? Math.min(rawLastSaved, now) : now;
  // V1.1 仙途三槽悬赏清洗与旧档补齐
  merged.bounties = sanitizeBounties(obj.bounties, merged);
  // 载入时自动补全已满足条件的成就与法相皮肤（并校验 activeSkin 归属）
  evaluateAchievementsAndSkins(merged);
  return merged;
}

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const rawLastSaved =
      parsed && typeof parsed === 'object'
        ? Number((parsed as Record<string, unknown>).lastSavedAt)
        : NaN;
    const clockRolledBack = Number.isFinite(rawLastSaved) && rawLastSaved > now;
    const rawVersion =
      parsed && typeof parsed === 'object' ? Number((parsed as Record<string, unknown>).version) || 1 : 1;
    const sanitized = sanitizeSave(parsed);
    if (clockRolledBack) {
      writeSave(sanitized, false);
    } else if (rawVersion < 6) {
      writeSave(sanitized, true);
    }
    return sanitized;
  } catch {
    return createInitialSave();
  }
}

export function writeSave(save: SaveData, preserveTimestamp = false): void {
  try {
    // 落盘前强护栏：杜绝任何 Infinity/NaN 被 JSON.stringify 写成 null 损坏存档
    save.qi = safeDec(save.qi, 0);
    save.stones = decFloor(safeDec(save.stones, 0));
    save.herbs = decFloor(safeDec(save.herbs, 0));
    if (save.artifactEssence !== undefined) {
      save.artifactEssence = decFloor(safeDec(save.artifactEssence, 0));
    }
    if (save.sect) {
      save.sect.daoYun = decFloor(safeDec(save.sect.daoYun, 0));
    }
    if (!preserveTimestamp) {
      save.lastSavedAt = Date.now();
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore
  }
}

export function clearSave(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function exportSaveCode(save: SaveData): string {
  return encodeCompactSaveV6(save);
}

export function importSaveCode(code: string): SaveData | null {
  try {
    const trimmed = code.trim().replace(/\s+/g, '');
    if (trimmed.startsWith('MOYU6:')) {
      const decoded = decodeCompactSaveV6(trimmed.slice(6));
      return decoded ? sanitizeSave(decoded) : null;
    }
    const payload =
      trimmed.startsWith('MOYU5:') ||
      trimmed.startsWith('MOYU4:') ||
      trimmed.startsWith('MOYU3:') ||
      trimmed.startsWith('MOYU2:') ||
      trimmed.startsWith('MOYU1:')
        ? trimmed.slice(6)
        : trimmed;
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed.version !== 1 &&
        parsed.version !== 2 &&
        parsed.version !== 3 &&
        parsed.version !== 4 &&
        parsed.version !== 5 &&
        parsed.version !== 6)
    ) {
      return null;
    }
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}
