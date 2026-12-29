import { ACHIEVEMENT_ORDER, PLAYER_SKIN_ORDER } from './achievements';
import { UNIQUE_BESTIARY_ENTRIES } from './bestiary';
import { DAO_HEART_ORDER, LOADOUT_PRESET_ORDER } from './builds';
import {
  ACTIVE_SKILL_ORDER,
  ELEMENT_ROOT_ORDER,
  GEAR_SET_ORDER,
  PET_ORDER,
  PILL_ORDER,
  SKILL_ORDER,
  SLOT_ORDER,
} from './data';
import { decFromSaveValue, decToSaveValue } from './mathSafe';
import { evaluateItemScore } from './stats';
import { TALENT_TREE } from './talents';
import type {
  ActiveSkillId,
  ActiveVowState,
  ArtifactInscriptionId,
  BountyKind,
  BountyRewardKind,
  BountySaveState,
  BountySlotState,
  BuildLoadoutSlot,
  CaveAbodeSave,
  DaoHeartId,
  ElementRootId,
  EquipSlot,
  EquipmentItem,
  ExpeditionSlotState,
  GearSetId,
  HeavenlyVowId,
  LoadoutPreset,
  NatalArtifactId,
  NatalArtifactSave,
  NumberFormatMode,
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
  TrialRunMode,
} from './types';
import {
  BOUNTY_KIND_ORDER,
  BOUNTY_REWARD_KIND_ORDER,
  CAVE_ARRAY_ORDER,
  createDefaultCaveAbode,
  createDefaultNatalArtifact,
  createDefaultSectState,
  DEFAULT_SECT_NAME,
  EXPEDITION_ZONE_ORDER,
  HEAVENLY_VOW_ORDER,
  INSCRIPTION_ORDER,
  NATAL_ARTIFACT_ORDER,
  SECT_DISCIPLE_ORDER,
  SECT_DOCTRINE_ORDER,
  SECT_LAW_ORDER,
  TACTICAL_ELIXIR_ORDER,
} from './worldSystems';

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64URL_REV: Record<string, number> = {};
for (let i = 0; i < B64URL.length; i += 1) {
  B64URL_REV[B64URL[i]] = i;
}

const STAT_ORDER: StatKey[] = [
  'maxHp',
  'atk',
  'def',
  'critChance',
  'critMult',
  'atkSpeed',
  'lifesteal',
  'penetration',
  'comboChance',
  'dodgeChance',
  'dmgReduce',
  'qiGainPct',
  'stoneGainPct',
  'dropLuck',
  'skillPowerPct',
  'petPowerPct',
  'finalDmgPct',
];

const TRIAL_MODES: TrialRunMode[] = ['single', 'auto_next', 'auto_repeat'];
const NUM_FORMATS: NumberFormatMode[] = ['zh', 'en', 'sci'];

const STAT_TO_IDX = new Map<StatKey, number>(STAT_ORDER.map((k, i) => [k, i]));
const SLOT_TO_IDX = new Map<EquipSlot, number>(SLOT_ORDER.map((k, i) => [k, i]));
const SET_TO_IDX = new Map<GearSetId, number>(GEAR_SET_ORDER.map((k, i) => [k, i]));
const ROOT_TO_IDX = new Map<ElementRootId, number>(ELEMENT_ROOT_ORDER.map((k, i) => [k, i]));
const BESTIARY_TO_IDX = new Map<string, number>(UNIQUE_BESTIARY_ENTRIES.map((e, i) => [e.id, i]));

/** 纯 TypeScript 同步 LZ-String 压缩（Base64url 字母表，全移动端浏览器/微信/QQ 兼容，零外部依赖） */
export function lzCompressBase64Url(uncompressed: string): string {
  if (!uncompressed) return '';
  const bitsPerChar = 6;
  const dictionary: Record<string, number> = Object.create(null);
  const dictionaryToCreate: Record<string, boolean> = Object.create(null);
  let c = '';
  let wc = '';
  let w = '';
  let enlargeIn = 2;
  let dictSize = 3;
  let numBits = 2;
  const data: string[] = [];
  let dataVal = 0;
  let dataPos = 0;

  const writeBits = (value: number, bits: number): void => {
    let val = value;
    for (let i = 0; i < bits; i += 1) {
      dataVal = (dataVal << 1) | (val & 1);
      if (dataPos === bitsPerChar - 1) {
        dataPos = 0;
        data.push(B64URL[dataVal]);
        dataVal = 0;
      } else {
        dataPos += 1;
      }
      val >>= 1;
    }
  };

  const emitWord = (word: string): void => {
    if (dictionaryToCreate[word]) {
      const code = word.charCodeAt(0);
      if (code < 256) {
        writeBits(0, numBits);
        writeBits(code, 8);
      } else {
        writeBits(1, numBits);
        writeBits(code, 16);
      }
      enlargeIn -= 1;
      if (enlargeIn === 0) {
        enlargeIn = 1 << numBits;
        numBits += 1;
      }
      delete dictionaryToCreate[word];
    } else {
      writeBits(dictionary[word], numBits);
    }
    enlargeIn -= 1;
    if (enlargeIn === 0) {
      enlargeIn = 1 << numBits;
      numBits += 1;
    }
  };

  for (let ii = 0; ii < uncompressed.length; ii += 1) {
    c = uncompressed.charAt(ii);
    if (dictionary[c] === undefined) {
      dictionary[c] = dictSize++;
      dictionaryToCreate[c] = true;
    }
    wc = w + c;
    if (dictionary[wc] !== undefined) {
      w = wc;
    } else {
      emitWord(w);
      dictionary[wc] = dictSize++;
      w = c;
    }
  }

  if (w !== '') {
    emitWord(w);
  }

  // 结束标记 2
  writeBits(2, numBits);

  // 刷出末尾未满 6 bit 的缓冲
  while (true) {
    dataVal <<= 1;
    if (dataPos === bitsPerChar - 1) {
      data.push(B64URL[dataVal]);
      break;
    }
    dataPos += 1;
  }

  return data.join('');
}

export function lzDecompressBase64Url(compressed: string): string | null {
  if (!compressed) return '';
  const length = compressed.length;
  const resetValue = 32;
  const dictionary: string[] = ['0', '1', '2'];
  let enlargeIn = 4;
  let dictSize = 4;
  let numBits = 3;
  let entry = '';
  const result: string[] = [];
  let w = '';
  const data = {
    val: B64URL_REV[compressed.charAt(0)],
    position: resetValue,
    index: 1,
  };
  if (data.val === undefined) return null;

  const readBits = (maxPower: number): number => {
    let bits = 0;
    let power = 1;
    while (power !== maxPower) {
      const resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) {
        data.position = resetValue;
        const nextVal = B64URL_REV[compressed.charAt(data.index++)];
        if (nextVal === undefined) {
          if (data.index > length + 1) return -1;
          data.val = 0;
        } else {
          data.val = nextVal;
        }
      }
      bits |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }
    return bits;
  };

  const next = readBits(4);
  if (next === 2) return '';
  let c: string;
  if (next === 0) {
    const ch = readBits(256);
    if (ch < 0) return null;
    c = String.fromCharCode(ch);
  } else if (next === 1) {
    const ch = readBits(65536);
    if (ch < 0) return null;
    c = String.fromCharCode(ch);
  } else {
    return null;
  }
  dictionary[3] = c;
  w = c;
  result.push(c);

  while (true) {
    if (data.index > length + 1) return null;
    let code = readBits(1 << numBits);
    if (code < 0) return null;
    if (code === 0) {
      const ch = readBits(256);
      if (ch < 0) return null;
      dictionary[dictSize++] = String.fromCharCode(ch);
      code = dictSize - 1;
      enlargeIn -= 1;
    } else if (code === 1) {
      const ch = readBits(65536);
      if (ch < 0) return null;
      dictionary[dictSize++] = String.fromCharCode(ch);
      code = dictSize - 1;
      enlargeIn -= 1;
    } else if (code === 2) {
      return result.join('');
    }

    if (enlargeIn === 0) {
      enlargeIn = 1 << numBits;
      numBits += 1;
    }

    if (dictionary[code] !== undefined) {
      entry = dictionary[code];
    } else if (code === dictSize) {
      entry = w + w.charAt(0);
    } else {
      return null;
    }
    result.push(entry);

    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn -= 1;
    w = entry;
    if (enlargeIn === 0) {
      enlargeIn = 1 << numBits;
      numBits += 1;
    }
  }
}

/** 将星图已点节点打包为 6-bit Base64url 位图（千星最多 ~168 字符，尾零自动裁剪，严格兼容旧档） */
function encodeTalentBitset(nodeIds: string[]): string {
  const count = TALENT_TREE.nodes.length;
  const sextets = new Uint8Array(Math.ceil(count / 6));
  for (const id of nodeIds) {
    const nd = TALENT_TREE.byId.get(id);
    if (!nd) continue;
    const bit = nd.num;
    sextets[Math.floor(bit / 6)] |= 1 << (bit % 6);
  }
  let end = sextets.length;
  while (end > 0 && sextets[end - 1] === 0) end -= 1;
  let out = '';
  for (let i = 0; i < end; i += 1) {
    out += B64URL[sextets[i]];
  }
  return out;
}

function decodeTalentBitset(str: string): string[] {
  const ids: string[] = ['origin'];
  if (!str) return ids;
  const seen = new Set<string>(['origin']);
  for (let i = 0; i < str.length; i += 1) {
    const bits = B64URL_REV[str.charAt(i)];
    if (bits === undefined) continue;
    for (let b = 0; b < 6; b += 1) {
      if ((bits & (1 << b)) !== 0) {
        const idx = i * 6 + b;
        const nd = TALENT_TREE.nodes[idx];
        if (nd && !seen.has(nd.id)) {
          seen.add(nd.id);
          ids.push(nd.id);
        }
      }
    }
  }
  return ids;
}

/** 将成就列表打包为 6-bit Base64url 位图（无上限扩容，不突破 JS 53 位精度，尾零自动裁剪） */
function encodeAchievementBitset(achIds: string[]): string {
  const achSet = new Set(achIds);
  const sextets = new Uint8Array(Math.ceil(ACHIEVEMENT_ORDER.length / 6));
  for (let i = 0; i < ACHIEVEMENT_ORDER.length; i += 1) {
    if (achSet.has(ACHIEVEMENT_ORDER[i])) {
      sextets[Math.floor(i / 6)] |= 1 << (i % 6);
    }
  }
  let end = sextets.length;
  while (end > 0 && sextets[end - 1] === 0) end -= 1;
  let out = '';
  for (let i = 0; i < end; i += 1) {
    out += B64URL[sextets[i]];
  }
  return out;
}

/** 兼容解析新格式 Base64url 成就位图与历史 MOYU6 数值位掩码 */
function decodeAchievementBitset(raw: unknown): string[] {
  const achs: string[] = [];
  if (typeof raw === 'string') {
    for (let i = 0; i < raw.length; i += 1) {
      const bits = B64URL_REV[raw.charAt(i)];
      if (bits === undefined) continue;
      for (let b = 0; b < 6; b += 1) {
        if ((bits & (1 << b)) !== 0) {
          const id = ACHIEVEMENT_ORDER[i * 6 + b];
          if (id) achs.push(id);
        }
      }
    }
    return achs;
  }
  const mask = Number(raw) || 0;
  if (Number.isFinite(mask) && mask > 0) {
    ACHIEVEMENT_ORDER.forEach((id, i) => {
      if (i < 53 && Math.floor(mask / 2 ** i) % 2 === 1) {
        achs.push(id);
      }
    });
  }
  return achs;
}

function trimTrailingZeros(arr: number[]): number[] {
  let end = arr.length;
  while (end > 0 && arr[end - 1] === 0) end -= 1;
  return arr.slice(0, end);
}

/** 紧缩数值精度（避免 16 位浮噪拖长存档，保持游戏数值无损） */
function compactNum(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v < 1e9) return Math.round(v * 1000) / 1000;
  return Number(v.toPrecision(10));
}

type CompactItemTuple = [
  number, // slotIdx
  number, // rarity
  number, // itemLevel
  number, // setIdx (-1 = none)
  number, // locked (0|1)
  string, // name
  number, // baseStatIdx
  number, // baseKind (0=flat, 1=pct)
  number, // baseVal
  ...number[] // flat affix triples [statIdx, kind, val, ...]
];

function encodeItem(item: EquipmentItem | null): CompactItemTuple | 0 {
  if (!item) return 0;
  const tuple: CompactItemTuple = [
    SLOT_TO_IDX.get(item.slot) ?? 0,
    item.rarity,
    item.itemLevel,
    item.setId ? (SET_TO_IDX.get(item.setId) ?? -1) : -1,
    item.locked ? 1 : 0,
    item.name,
    STAT_TO_IDX.get(item.baseMod.stat) ?? 0,
    item.baseMod.kind === 'pct' ? 1 : 0,
    compactNum(item.baseMod.value),
  ];
  for (const a of item.affixes) {
    tuple.push(
      STAT_TO_IDX.get(a.stat) ?? 0,
      a.kind === 'pct' ? 1 : 0,
      compactNum(a.value)
    );
  }
  return tuple;
}

let decodedItemSeq = 1;
function decodeItem(raw: CompactItemTuple | 0 | null | undefined): EquipmentItem | null {
  if (!raw || !Array.isArray(raw) || raw.length < 9) return null;
  const slot = SLOT_ORDER[raw[0]] ?? 'weapon';
  const rarity = Math.max(0, Math.min(11, Math.floor(Number(raw[1]) || 0))) as RarityId;
  const itemLevel = Math.max(1, Math.floor(Number(raw[2]) || 1));
  const setIdx = Number(raw[3]);
  const setId = setIdx >= 0 && setIdx < GEAR_SET_ORDER.length ? GEAR_SET_ORDER[setIdx] : undefined;
  const locked = Boolean(raw[4]);
  const name = typeof raw[5] === 'string' && raw[5] ? raw[5] : '无名法宝';
  const baseMod: StatModifier = {
    stat: STAT_ORDER[raw[6]] ?? 'atk',
    kind: raw[7] === 1 ? 'pct' : 'flat',
    value: Math.max(1, Number(raw[8]) || 1),
  };
  const affixes: StatModifier[] = [];
  for (let i = 9; i + 2 < raw.length; i += 3) {
    const statIdx = Number(raw[i]);
    const stat = Number.isInteger(statIdx) ? STAT_ORDER[statIdx] : undefined;
    if (!stat) continue;
    affixes.push({
      stat,
      kind: Number(raw[i + 1]) === 1 ? 'pct' : 'flat',
      value: Math.max(0, Number(raw[i + 2]) || 0),
    });
  }
  decodedItemSeq += 1;
  return {
    id: `imp_${decodedItemSeq.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name,
    slot,
    rarity,
    itemLevel,
    setId,
    baseMod,
    affixes,
    locked,
    power: evaluateItemScore({ baseMod, affixes, setId }),
    obtainedAt: Date.now(),
  };
}

/**
 * 导出超短压缩存档码（MOYU6: 位置元组 + 576星位图 + 纯TS LZ-Base64url 压缩）
 * 相比旧版 MOYU5 缩小 15×~30×，百件神装 + 满星图仍可轻松塞进手机微信/QQ单条消息。
 */
export function encodeCompactSaveV6(save: SaveData): string {
  const sal = save.autoSalvage;
  let flags = 0;
  if (save.autoAdvance) flags |= 1;
  if (save.autoBreakthrough) flags |= 2;
  if (save.soundEnabled) flags |= 4;
  if (sal.enabled) flags |= 8;
  if (sal.salvageLowerPower) flags |= 16;
  if (sal.keepSets) flags |= 32;
  if (sal.keepHigherPower) flags |= 64;
  if (sal.salvageReplacedOnEquip !== false) flags |= 128;
  if (save.powerSaver) flags |= 256;
  if ((save.version ?? 6) >= 6) flags |= 512;
  if (save.bossRush) flags |= 1024;

  // 紧凑核心标量表
  const core = [
    save.daoName,
    save.playerLevel,
    save.tribulationStage,
    decToSaveValue(save.qi),
    decToSaveValue(save.stones),
    decToSaveValue(save.herbs),
    save.bagCapacity,
    save.totalKills,
    save.totalBossKills,
    save.floor,
    save.maxFloor,
    save.wave,
    flags,
    sal.maxRarity,
    TRIAL_MODES.indexOf(save.trialMode ?? 'auto_next'),
    NUM_FORMATS.indexOf(save.numberFormat ?? 'zh'),
    ROOT_TO_IDX.get(save.mainRoot ?? 'metal') ?? 0,
    save.forgeWishSet ? (SET_TO_IDX.get(save.forgeWishSet) ?? -1) : -1,
    save.ascensionCount ?? 0,
    save.ascensionPoints ?? 0,
    save.ascensionBestFloor ?? 0,
    save.chaosInfusion ?? 0,
    save.migrationTalentBonus ?? 0,
    save.towerCleared ?? 0,
    save.herbCleared ?? 0,
    save.swordCleared ?? 0,
    save.huntCleared ?? 0,
    save.breakthroughFailStreak ?? 0,
    save.pityMid ?? 0,
    save.pityHigh ?? 0,
    Math.floor((save.lastSavedAt || Date.now()) / 1000),
    Math.floor((save.createdAt || Date.now()) / 1000),
    save.totalSalvaged ?? 0,
    save.totalForged ?? 0,
    save.highestTribulationStage ?? save.tribulationStage ?? 0,
    save.ascensionBracketUsed ?? 0,
    save.ascensionBracketFloor ?? save.ascensionBestFloor ?? 0,
    Math.max(0, DAO_HEART_ORDER.indexOf(save.daoHeart ?? 'none')),
    Math.max(0, LOADOUT_PRESET_ORDER.indexOf(save.loadoutPreset ?? 'balanced')),
    Math.max(0, Math.floor(save.stealthSeconds ?? 0)),
    Math.max(0, Math.floor(save.stealthActions ?? 0)),
  ];

  const slotEnh = trimTrailingZeros(SLOT_ORDER.map((s) => save.slotEnhance[s] ?? 0));
  const skills = trimTrailingZeros(SKILL_ORDER.map((id) => save.skills[id] ?? 0));
  const eqSkills = save.equippedSkills
    .map((id) => ACTIVE_SKILL_ORDER.indexOf(id))
    .filter((i) => i >= 0);
  const roots = trimTrailingZeros(ELEMENT_ROOT_ORDER.map((id) => save.roots[id] ?? 0));
  const pets = trimTrailingZeros(PET_ORDER.map((id) => save.pets[id] ?? 0));
  const actPets = save.activePets
    .map((id) => PET_ORDER.indexOf(id))
    .filter((i) => i >= 0);
  const pills = trimTrailingZeros(PILL_ORDER.map((id) => save.pills[id] ?? 0));

  const bestiaryPairs: Array<number | string> = [];
  for (const [k, v] of Object.entries(save.bestiary)) {
    if (!v || v <= 0) continue;
    const idx = BESTIARY_TO_IDX.get(k);
    bestiaryPairs.push(idx !== undefined ? idx : k, Math.floor(v));
  }

  const talentBits = encodeTalentBitset(save.talentNodes ?? ['origin']);
  const equipped = SLOT_ORDER.map((s) => encodeItem(save.equipped[s]));
  const bag = save.bag.map((it) => encodeItem(it));

  const activeSkinIdx = Math.max(0, PLAYER_SKIN_ORDER.indexOf(save.activeSkin ?? 'default'));
  const unlockedSkinSet = new Set<PlayerSkinId>(save.unlockedSkins ?? ['default']);
  unlockedSkinSet.add('default');
  let unlockedSkinMask = 0;
  PLAYER_SKIN_ORDER.forEach((id, i) => {
    if (unlockedSkinSet.has(id)) unlockedSkinMask += 2 ** i;
  });
  const achievementBits = encodeAchievementBitset(save.achievements ?? []);
  const skinAchTuple: [number, number, string] = [
    activeSkinIdx,
    unlockedSkinMask,
    achievementBits,
  ];

  const redeemedCodes = Array.isArray(save.redeemedCodes)
    ? save.redeemedCodes.filter((c) => typeof c === 'string' && c.length > 0)
    : [];

  // V0.8 世界体系紧凑尾槽（arr[15]），旧版 MOYU6 不含此槽时由 decodeCompactSaveV6 与 sanitizeSave 无缝兼容
  const art = save.natalArtifact ?? createDefaultNatalArtifact();
  const cave = save.cave ?? createDefaultCaveAbode();
  const artTuple = [
    Math.max(0, NATAL_ARTIFACT_ORDER.indexOf(art.id)),
    art.level ?? 0,
    (art.inscriptions ?? [])
      .map((id) => INSCRIPTION_ORDER.indexOf(id))
      .filter((i) => i >= 0),
    (art.unlockedInscriptions ?? [])
      .map((id) => INSCRIPTION_ORDER.indexOf(id))
      .filter((i) => i >= 0),
  ];
  const autoElixirMask = TACTICAL_ELIXIR_ORDER.reduce(
    (mask, id, i) => mask | (cave.autoElixirs?.[id] ? 1 << i : 0),
    0
  );
  const caveTuple = [
    cave.veinLevel ?? 0,
    Math.max(0, CAVE_ARRAY_ORDER.indexOf(cave.arrayFocus ?? 'qi')),
    trimTrailingZeros(TACTICAL_ELIXIR_ORDER.map((id) => cave.elixirs?.[id] ?? 0)),
    autoElixirMask,
    (cave.expeditions ?? []).map((ex) => [
      Math.max(0, EXPEDITION_ZONE_ORDER.indexOf(ex.zoneId)),
      Math.max(0, PET_ORDER.indexOf(ex.petId)),
      Math.floor((ex.startedAt || Date.now()) / 1000),
      Math.floor(ex.durationSec || 180),
    ]),
  ];
  const activeVowTuple = save.activeVow
    ? [
        Math.max(0, HEAVENLY_VOW_ORDER.indexOf(save.activeVow.id)),
        save.activeVow.targetFloor,
        Math.floor((save.activeVow.startedAt || Date.now()) / 1000),
      ]
    : 0;
  const completedVowsMask = HEAVENLY_VOW_ORDER.reduce(
    (mask, id, i) => mask | ((save.completedVows ?? []).includes(id) ? 1 << i : 0),
    0
  );
  const tempBuffTuples = (save.tempBuffs ?? [])
    .filter((b) => b && b.remainingSec > 1)
    .map((b) => [
      b.id,
      b.label,
      b.color,
      Math.round(b.remainingSec),
      compactNum(b.dmgPct ?? 0),
      compactNum(b.atkSpeedPct ?? 0),
      compactNum(b.critBonus ?? 0),
      compactNum(b.dmgReduceBonus ?? 0),
      compactNum(b.qiMultAdd ?? 0),
      compactNum(b.herbMultAdd ?? 0),
      compactNum(b.dropLuckAdd ?? 0),
      compactNum(b.stoneMultAdd ?? 0),
      compactNum(b.tribulationRateBonus ?? 0),
    ]);
  const rawBuildSlots = Array.isArray(save.buildLoadouts) ? save.buildLoadouts : [];
  const buildLoadoutsTuple = [0, 1, 2].map((idx) => {
    const slot = rawBuildSlots[idx];
    if (!slot) return 0;
    return [
      slot.name,
      Math.max(0, DAO_HEART_ORDER.indexOf(slot.daoHeart)),
      (slot.equippedSkills ?? [])
        .map((id) => ACTIVE_SKILL_ORDER.indexOf(id))
        .filter((i) => i >= 0),
      (slot.activePets ?? [])
        .map((id) => PET_ORDER.indexOf(id))
        .filter((i) => i >= 0),
      ROOT_TO_IDX.get(slot.mainRoot) ?? 0,
      Math.max(0, LOADOUT_PRESET_ORDER.indexOf(slot.loadoutPreset)),
      Math.max(0, NATAL_ARTIFACT_ORDER.indexOf(slot.natalArtifactId)),
      (slot.inscriptions ?? [])
        .map((id) => INSCRIPTION_ORDER.indexOf(id))
        .filter((i) => i >= 0),
      Math.max(0, CAVE_ARRAY_ORDER.indexOf(slot.caveArrayFocus)),
      Math.floor((slot.savedAt || Date.now()) / 1000),
    ];
  });
  const activeBuildSlotEncoded =
    save.activeBuildSlot === 0 || save.activeBuildSlot === 1 || save.activeBuildSlot === 2
      ? save.activeBuildSlot
      : -1;
  const battlePerfMask =
    (save.disableShake ? 1 : 0) |
    (save.disableFloatingText ? 2 : 0) |
    (save.disableBanners ? 4 : 0);
  const v9Tuple = [
    save.bgmEnabled ? 1 : 0,
    save.guideDismissed ? 1 : 0,
    Math.max(0, Math.floor(save.totalReforged ?? 0)),
    Math.round(Math.max(0, Math.min(1, save.sfxVolume ?? 0.75)) * 100),
    Math.round(Math.max(0, Math.min(1, save.bgmVolume ?? 0.45)) * 100),
    battlePerfMask,
  ];
  const sect = save.sect ?? createDefaultSectState();
  const sectLawsMask = SECT_LAW_ORDER.reduce(
    (mask, id, i) => mask | ((sect.laws ?? []).includes(id) ? 1 << i : 0),
    0
  );
  const sectSubArtIdx = sect.subArtifactId
    ? NATAL_ARTIFACT_ORDER.indexOf(sect.subArtifactId)
    : -1;
  const sectTuple = [
    sect.founded ? 1 : 0,
    sect.name || DEFAULT_SECT_NAME,
    Math.max(0, SECT_DOCTRINE_ORDER.indexOf(sect.doctrine)),
    decToSaveValue(sect.daoYun ?? 0),
    trimTrailingZeros(SECT_DISCIPLE_ORDER.map((id) => sect.disciples?.[id] ?? 0)),
    sectLawsMask,
    sectSubArtIdx,
  ];
  const bountiesTuple = save.bounties
    ? [
        Math.max(0, Math.floor(save.bounties.completedCount ?? 0)),
        (save.bounties.slots ?? []).slice(0, 3).map((slot) => [
          Math.max(0, BOUNTY_KIND_ORDER.indexOf(slot.kind)),
          Math.max(1, Math.floor(slot.target || 1)),
          Math.max(0, Math.floor(slot.progress || 0)),
          Math.max(0, BOUNTY_REWARD_KIND_ORDER.indexOf(slot.rewardKind)),
          Math.max(1, Math.floor(slot.rewardAmt || 1)),
          slot.id || '',
          slot.label || '',
        ]),
      ]
    : 0;
  const worldTuple = [
    decToSaveValue(save.artifactEssence ?? 0),
    artTuple,
    save.encounterSlips ?? 1,
    Math.round(save.encounterTimerSec ?? 0),
    save.activeEncounterId ?? '',
    save.encounterHistory ?? [],
    save.totalEncounters ?? 0,
    caveTuple,
    activeVowTuple,
    completedVowsMask,
    tempBuffTuples,
    buildLoadoutsTuple,
    activeBuildSlotEncoded,
    v9Tuple,
    sectTuple,
    bountiesTuple,
  ];

  const payload: unknown[] = [
    6,
    core,
    slotEnh,
    skills,
    eqSkills,
    roots,
    pets,
    actPets,
    pills,
    bestiaryPairs,
    talentBits,
    equipped,
    bag,
    skinAchTuple,
    redeemedCodes,
    worldTuple,
  ];
  const rawJson = JSON.stringify(payload);
  return `MOYU6:${lzCompressBase64Url(rawJson)}`;
}

/** 解码 MOYU6 紧凑存档码为标准 SaveData 兼容对象（随后由 sanitizeSave 完成统一校验） */
export function decodeCompactSaveV6(codeBody: string): Record<string, unknown> | null {
  try {
    const json = lzDecompressBase64Url(codeBody);
    if (!json) return null;
    const arr = JSON.parse(json);
    if (!Array.isArray(arr) || arr[0] !== 6 || arr.length < 13) return null;

    const core = arr[1] as unknown[];
    const slotEnhArr = (arr[2] as number[]) ?? [];
    const skillsArr = (arr[3] as number[]) ?? [];
    const eqSkillsIdx = (arr[4] as number[]) ?? [];
    const rootsArr = (arr[5] as number[]) ?? [];
    const petsArr = (arr[6] as number[]) ?? [];
    const actPetsIdx = (arr[7] as number[]) ?? [];
    const pillsArr = (arr[8] as number[]) ?? [];
    const bestiaryPairs = (arr[9] as Array<number | string>) ?? [];
    const talentBits = String(arr[10] ?? '');
    const equippedArr = (arr[11] as Array<CompactItemTuple | 0>) ?? [];
    const bagArr = (arr[12] as Array<CompactItemTuple | 0>) ?? [];

    const flags = Number(core[12]) || 0;
    const maxRarity = Number(core[13]);
    const trialMode = TRIAL_MODES[Number(core[14])] ?? 'auto_next';
    const numberFormat = NUM_FORMATS[Number(core[15])] ?? 'zh';
    const mainRoot = ELEMENT_ROOT_ORDER[Number(core[16])] ?? 'metal';
    const wishIdx = Number(core[17]);
    const forgeWishSet =
      wishIdx >= 0 && wishIdx < GEAR_SET_ORDER.length ? GEAR_SET_ORDER[wishIdx] : null;

    const slotEnhance: Record<string, number> = {};
    SLOT_ORDER.forEach((s, i) => {
      slotEnhance[s] = Number(slotEnhArr[i]) || 0;
    });

    const skills: Record<string, number> = {};
    SKILL_ORDER.forEach((id, i) => {
      skills[id] = Number(skillsArr[i]) || 0;
    });

    const equippedSkills: ActiveSkillId[] = eqSkillsIdx
      .map((i) => ACTIVE_SKILL_ORDER[i])
      .filter((id): id is ActiveSkillId => Boolean(id));

    const roots: Record<string, number> = {};
    ELEMENT_ROOT_ORDER.forEach((id, i) => {
      roots[id] = Number(rootsArr[i]) || 0;
    });

    const pets: Record<string, number> = {};
    PET_ORDER.forEach((id, i) => {
      pets[id] = Number(petsArr[i]) || 0;
    });

    const activePets: PetId[] = actPetsIdx
      .map((i) => PET_ORDER[i])
      .filter((id): id is PetId => Boolean(id));

    const pills: Record<string, number> = {};
    PILL_ORDER.forEach((id, i) => {
      pills[id] = Number(pillsArr[i]) || 0;
    });

    const bestiary: Record<string, number> = {};
    for (let i = 0; i + 1 < bestiaryPairs.length; i += 2) {
      const keyOrIdx = bestiaryPairs[i];
      const cnt = Number(bestiaryPairs[i + 1]) || 0;
      if (cnt <= 0) continue;
      if (typeof keyOrIdx === 'number') {
        const entry = UNIQUE_BESTIARY_ENTRIES[keyOrIdx];
        if (entry) bestiary[entry.id] = cnt;
      } else if (typeof keyOrIdx === 'string' && keyOrIdx) {
        bestiary[keyOrIdx] = cnt;
      }
    }

    const equipped: Record<string, EquipmentItem | null> = {};
    SLOT_ORDER.forEach((s, i) => {
      equipped[s] = decodeItem(equippedArr[i]);
    });

    const bag: EquipmentItem[] = [];
    for (const rawIt of bagArr) {
      const it = decodeItem(rawIt);
      if (it) bag.push(it);
    }

    let activeSkin: PlayerSkinId = 'default';
    let unlockedSkins: PlayerSkinId[] = ['default'];
    let achievements: string[] = [];
    if (arr.length >= 14 && Array.isArray(arr[13])) {
      const skinAchTuple = arr[13] as number[];
      const skinIdx = Math.floor(Number(skinAchTuple[0]) || 0);
      if (skinIdx >= 0 && skinIdx < PLAYER_SKIN_ORDER.length) {
        activeSkin = PLAYER_SKIN_ORDER[skinIdx];
      }
      const skinMask = Number(skinAchTuple[1]) || 0;
      if (Number.isFinite(skinMask) && skinMask > 0) {
        const skins: PlayerSkinId[] = ['default'];
        PLAYER_SKIN_ORDER.forEach((id, i) => {
          if (id !== 'default' && Math.floor(skinMask / 2 ** i) % 2 === 1) {
            skins.push(id);
          }
        });
        unlockedSkins = skins;
      }
      achievements = decodeAchievementBitset((skinAchTuple as unknown[])[2]);
    }

    const redeemedCodes: string[] = [];
    if (arr.length >= 15 && Array.isArray(arr[14])) {
      for (const rawCode of arr[14] as unknown[]) {
        if (typeof rawCode === 'string' && rawCode.trim()) {
          redeemedCodes.push(rawCode.trim().toUpperCase());
        }
      }
    }

    // V0.8 尾槽解码（不存在于旧版 MOYU6 时保持 undefined，由 sanitizeSave 走兼容默认值）
    let worldFields: Record<string, unknown> = {};
    if (arr.length >= 16 && Array.isArray(arr[15])) {
      const wt = arr[15] as unknown[];
      const artifactEssence = decFromSaveValue(wt[0], 0);
      const rawArt = Array.isArray(wt[1]) ? (wt[1] as unknown[]) : [];
      const artIdx = Number(rawArt[0]);
      const natalArtifact: NatalArtifactSave = {
        id:
          Number.isInteger(artIdx) && artIdx >= 0 && artIdx < NATAL_ARTIFACT_ORDER.length
            ? NATAL_ARTIFACT_ORDER[artIdx]
            : 'bamboo_swords',
        level: Math.max(0, Math.floor(Number(rawArt[1]) || 0)),
        inscriptions: Array.isArray(rawArt[2])
          ? (rawArt[2] as number[])
              .map((i) => INSCRIPTION_ORDER[i])
              .filter((id): id is ArtifactInscriptionId => Boolean(id))
          : [],
        unlockedInscriptions: Array.isArray(rawArt[3])
          ? (rawArt[3] as number[])
              .map((i) => INSCRIPTION_ORDER[i])
              .filter((id): id is ArtifactInscriptionId => Boolean(id))
          : [],
      };
      const encounterSlips = Math.max(0, Math.floor(Number(wt[2]) || 0));
      const encounterTimerSec = Math.max(0, Number(wt[3]) || 0);
      const activeEncounterId =
        typeof wt[4] === 'string' && wt[4].trim() ? wt[4].trim() : null;
      const encounterHistory = Array.isArray(wt[5])
        ? (wt[5] as unknown[]).filter((s): s is string => typeof s === 'string' && s.length > 0)
        : [];
      const totalEncounters = Math.max(0, Math.floor(Number(wt[6]) || 0));

      const rawCave = Array.isArray(wt[7]) ? (wt[7] as unknown[]) : [];
      const focusIdx = Number(rawCave[1]);
      const elixirArr = Array.isArray(rawCave[2]) ? (rawCave[2] as number[]) : [];
      const autoMask = Number(rawCave[3]) || 0;
      const elixirs = {} as Record<TacticalElixirId, number>;
      const autoElixirs = {} as Record<TacticalElixirId, boolean>;
      TACTICAL_ELIXIR_ORDER.forEach((id, i) => {
        elixirs[id] = Math.max(0, Math.floor(Number(elixirArr[i]) || 0));
        autoElixirs[id] = Boolean(autoMask & (1 << i));
      });
      const expeditions: ExpeditionSlotState[] = [];
      if (Array.isArray(rawCave[4])) {
        for (const rawEx of rawCave[4] as unknown[]) {
          if (!Array.isArray(rawEx) || rawEx.length < 4) continue;
          const zoneId = EXPEDITION_ZONE_ORDER[Number(rawEx[0])];
          const petId = PET_ORDER[Number(rawEx[1])];
          if (!zoneId || !petId) continue;
          expeditions.push({
            zoneId,
            petId,
            startedAt: (Number(rawEx[2]) || Math.floor(Date.now() / 1000)) * 1000,
            durationSec: Math.max(10, Math.floor(Number(rawEx[3]) || 180)),
          });
        }
      }
      const cave: CaveAbodeSave = {
        veinLevel: Math.max(0, Math.floor(Number(rawCave[0]) || 0)),
        arrayFocus:
          Number.isInteger(focusIdx) && focusIdx >= 0 && focusIdx < CAVE_ARRAY_ORDER.length
            ? CAVE_ARRAY_ORDER[focusIdx]
            : 'qi',
        elixirs,
        autoElixirs,
        expeditions,
      };

      let activeVow: ActiveVowState | null = null;
      if (Array.isArray(wt[8]) && wt[8].length >= 3) {
        const vowId = HEAVENLY_VOW_ORDER[Number(wt[8][0])];
        if (vowId) {
          activeVow = {
            id: vowId,
            targetFloor: Math.max(1, Math.floor(Number(wt[8][1]) || 60)),
            startedAt: (Number(wt[8][2]) || Math.floor(Date.now() / 1000)) * 1000,
          };
        }
      }

      const vowMask = Number(wt[9]) || 0;
      const completedVows: HeavenlyVowId[] = [];
      HEAVENLY_VOW_ORDER.forEach((id, i) => {
        if (vowMask & (1 << i)) completedVows.push(id);
      });

      const tempBuffs: TempBuffState[] = [];
      if (Array.isArray(wt[10])) {
        for (const rawB of wt[10] as unknown[]) {
          if (!Array.isArray(rawB) || rawB.length < 4) continue;
          const b: TempBuffState = {
            id: String(rawB[0] ?? ''),
            label: String(rawB[1] ?? ''),
            color: String(rawB[2] ?? '#68f0cf'),
            remainingSec: Math.max(0, Number(rawB[3]) || 0),
          };
          if (Number(rawB[4]) > 0) b.dmgPct = Number(rawB[4]);
          if (Number(rawB[5]) > 0) b.atkSpeedPct = Number(rawB[5]);
          if (Number(rawB[6]) > 0) b.critBonus = Number(rawB[6]);
          if (Number(rawB[7]) > 0) b.dmgReduceBonus = Number(rawB[7]);
          if (Number(rawB[8]) > 0) b.qiMultAdd = Number(rawB[8]);
          if (Number(rawB[9]) > 0) b.herbMultAdd = Number(rawB[9]);
          if (Number(rawB[10]) > 0) b.dropLuckAdd = Number(rawB[10]);
          if (Number(rawB[11]) > 0) b.stoneMultAdd = Number(rawB[11]);
          if (Number(rawB[12]) > 0) b.tribulationRateBonus = Number(rawB[12]);
          if (b.id && b.label && b.remainingSec > 0) tempBuffs.push(b);
        }
      }

      let buildLoadouts: Array<BuildLoadoutSlot | null> | undefined;
      if (wt.length > 11 && Array.isArray(wt[11])) {
        const rawSlots = wt[11] as unknown[];
        buildLoadouts = [0, 1, 2].map((idx) => {
          const rawSlot = rawSlots[idx];
          if (!Array.isArray(rawSlot) || rawSlot.length < 10) return null;
          const heartIdx = Number(rawSlot[1]);
          const rootIdx = Number(rawSlot[4]);
          const presetIdx = Number(rawSlot[5]);
          const artSlotIdx = Number(rawSlot[6]);
          const arraySlotIdx = Number(rawSlot[8]);
          return {
            name: typeof rawSlot[0] === 'string' ? rawSlot[0] : '',
            daoHeart:
              Number.isInteger(heartIdx) && heartIdx >= 0 && heartIdx < DAO_HEART_ORDER.length
                ? DAO_HEART_ORDER[heartIdx]
                : 'none',
            equippedSkills: Array.isArray(rawSlot[2])
              ? (rawSlot[2] as number[])
                  .map((i) => ACTIVE_SKILL_ORDER[i])
                  .filter((id): id is ActiveSkillId => Boolean(id))
              : [],
            activePets: Array.isArray(rawSlot[3])
              ? (rawSlot[3] as number[])
                  .map((i) => PET_ORDER[i])
                  .filter((id): id is PetId => Boolean(id))
              : [],
            mainRoot:
              Number.isInteger(rootIdx) && rootIdx >= 0 && rootIdx < ELEMENT_ROOT_ORDER.length
                ? ELEMENT_ROOT_ORDER[rootIdx]
                : 'metal',
            loadoutPreset:
              Number.isInteger(presetIdx) &&
              presetIdx >= 0 &&
              presetIdx < LOADOUT_PRESET_ORDER.length
                ? LOADOUT_PRESET_ORDER[presetIdx]
                : 'balanced',
            natalArtifactId:
              Number.isInteger(artSlotIdx) &&
              artSlotIdx >= 0 &&
              artSlotIdx < NATAL_ARTIFACT_ORDER.length
                ? NATAL_ARTIFACT_ORDER[artSlotIdx]
                : 'bamboo_swords',
            inscriptions: Array.isArray(rawSlot[7])
              ? (rawSlot[7] as number[])
                  .map((i) => INSCRIPTION_ORDER[i])
                  .filter((id): id is ArtifactInscriptionId => Boolean(id))
              : [],
            caveArrayFocus:
              Number.isInteger(arraySlotIdx) &&
              arraySlotIdx >= 0 &&
              arraySlotIdx < CAVE_ARRAY_ORDER.length
                ? CAVE_ARRAY_ORDER[arraySlotIdx]
                : 'qi',
            savedAt: (Number(rawSlot[9]) || Math.floor(Date.now() / 1000)) * 1000,
          };
        });
      }
      let activeBuildSlot: number | null | undefined;
      if (wt.length > 12) {
        const rawActiveSlot = Number(wt[12]);
        activeBuildSlot =
          Number.isInteger(rawActiveSlot) && rawActiveSlot >= 0 && rawActiveSlot <= 2
            ? rawActiveSlot
            : null;
      }

      let bgmEnabled: boolean | undefined;
      let guideDismissed: boolean | undefined;
      let totalReforged: number | undefined;
      let sfxVolume: number | undefined;
      let bgmVolume: number | undefined;
      let disableShake: boolean | undefined;
      let disableFloatingText: boolean | undefined;
      let disableBanners: boolean | undefined;
      if (wt.length > 13 && Array.isArray(wt[13])) {
        const v9 = wt[13] as unknown[];
        bgmEnabled = Boolean(v9[0]);
        guideDismissed = Boolean(v9[1]);
        totalReforged = Math.max(0, Math.floor(Number(v9[2]) || 0));
        if (v9.length > 3 && Number.isFinite(Number(v9[3]))) {
          sfxVolume = Math.max(0, Math.min(1, Number(v9[3]) / 100));
        }
        if (v9.length > 4 && Number.isFinite(Number(v9[4]))) {
          bgmVolume = Math.max(0, Math.min(1, Number(v9[4]) / 100));
        }
        if (v9.length > 5 && Number.isFinite(Number(v9[5]))) {
          const perfMask = Math.max(0, Math.floor(Number(v9[5]) || 0));
          disableShake = Boolean(perfMask & 1);
          disableFloatingText = Boolean(perfMask & 2);
          disableBanners = Boolean(perfMask & 4);
        }
      }

      let sect: SectSaveState | undefined;
      if (wt.length > 14 && Array.isArray(wt[14])) {
        const st = wt[14] as unknown[];
        const docIdx = Number(st[2]);
        const discArr = Array.isArray(st[4]) ? (st[4] as number[]) : [];
        const disciples = {} as Record<SectDiscipleId, number>;
        SECT_DISCIPLE_ORDER.forEach((id, i) => {
          disciples[id] = Math.max(0, Math.floor(Number(discArr[i]) || 0));
        });
        const lawMask = Number(st[5]) || 0;
        const laws: SectLawId[] = [];
        SECT_LAW_ORDER.forEach((id, i) => {
          if (lawMask & (1 << i)) laws.push(id);
        });
        const subArtIdx = st.length > 6 ? Number(st[6]) : -1;
        const subArtifactId: NatalArtifactId | null =
          Number.isInteger(subArtIdx) && subArtIdx >= 0 && subArtIdx < NATAL_ARTIFACT_ORDER.length
            ? NATAL_ARTIFACT_ORDER[subArtIdx]
            : null;
        sect = {
          founded: Boolean(st[0]),
          name: typeof st[1] === 'string' && st[1].trim() ? st[1].trim() : DEFAULT_SECT_NAME,
          doctrine:
            Number.isInteger(docIdx) && docIdx >= 0 && docIdx < SECT_DOCTRINE_ORDER.length
              ? SECT_DOCTRINE_ORDER[docIdx]
              : 'slack_sect',
          daoYun: decFromSaveValue(st[3], 0),
          disciples,
          laws,
          subArtifactId,
        };
      }

      let bounties: BountySaveState | undefined;
      if (wt.length > 15 && Array.isArray(wt[15])) {
        const bt = wt[15] as unknown[];
        const completedCount = Math.max(0, Math.floor(Number(bt[0]) || 0));
        const slots: BountySlotState[] = [];
        if (Array.isArray(bt[1])) {
          for (const rawSlot of bt[1] as unknown[]) {
            if (!Array.isArray(rawSlot) || rawSlot.length < 5) continue;
            const kindIdx = Number(rawSlot[0]);
            const rewardKindIdx = Number(rawSlot[3]);
            const kind: BountyKind | undefined =
              Number.isInteger(kindIdx) && kindIdx >= 0 && kindIdx < BOUNTY_KIND_ORDER.length
                ? BOUNTY_KIND_ORDER[kindIdx]
                : undefined;
            if (!kind) continue;
            const rewardKind: BountyRewardKind =
              Number.isInteger(rewardKindIdx) &&
              rewardKindIdx >= 0 &&
              rewardKindIdx < BOUNTY_REWARD_KIND_ORDER.length
                ? BOUNTY_REWARD_KIND_ORDER[rewardKindIdx]
                : 'essence';
            const target = Math.max(1, Math.floor(Number(rawSlot[1]) || 1));
            const progress = Math.max(0, Math.min(target, Math.floor(Number(rawSlot[2]) || 0)));
            const rewardAmt = Math.max(1, Math.floor(Number(rawSlot[4]) || 1));
            const id = typeof rawSlot[5] === 'string' && rawSlot[5].trim() ? rawSlot[5].trim() : '';
            const label = typeof rawSlot[6] === 'string' && rawSlot[6].trim() ? rawSlot[6].trim() : '';
            slots.push({ id, kind, label, target, progress, rewardKind, rewardAmt });
          }
        }
        bounties = { slots, completedCount };
      }

      worldFields = {
        artifactEssence,
        natalArtifact,
        encounterSlips,
        encounterTimerSec,
        activeEncounterId,
        encounterHistory,
        totalEncounters,
        cave,
        activeVow,
        completedVows,
        tempBuffs,
        ...(buildLoadouts !== undefined ? { buildLoadouts } : {}),
        ...(activeBuildSlot !== undefined ? { activeBuildSlot } : {}),
        ...(bgmEnabled !== undefined ? { bgmEnabled } : {}),
        ...(guideDismissed !== undefined ? { guideDismissed } : {}),
        ...(totalReforged !== undefined ? { totalReforged } : {}),
        ...(sfxVolume !== undefined ? { sfxVolume } : {}),
        ...(bgmVolume !== undefined ? { bgmVolume } : {}),
        ...(disableShake !== undefined ? { disableShake } : {}),
        ...(disableFloatingText !== undefined ? { disableFloatingText } : {}),
        ...(disableBanners !== undefined ? { disableBanners } : {}),
        ...(sect !== undefined ? { sect } : {}),
        ...(bounties !== undefined ? { bounties } : {}),
      };
    }

    const lastSavedSec = Number(core[30]) || Math.floor(Date.now() / 1000);
    const createdSec = Number(core[31]) || lastSavedSec;
    const daoHeartIdx = core.length > 37 ? Number(core[37]) : 0;
    const daoHeart: DaoHeartId =
      Number.isInteger(daoHeartIdx) && daoHeartIdx >= 0 && daoHeartIdx < DAO_HEART_ORDER.length
        ? DAO_HEART_ORDER[daoHeartIdx]
        : 'none';
    const presetIdx = core.length > 38 ? Number(core[38]) : 0;
    const loadoutPreset: LoadoutPreset =
      Number.isInteger(presetIdx) && presetIdx >= 0 && presetIdx < LOADOUT_PRESET_ORDER.length
        ? LOADOUT_PRESET_ORDER[presetIdx]
        : 'balanced';
    const stealthSeconds = core.length > 39 ? Math.max(0, Math.floor(Number(core[39]) || 0)) : 0;
    const stealthActions = core.length > 40 ? Math.max(0, Math.floor(Number(core[40]) || 0)) : 0;

    return {
      version: (flags & 512) ? 6 : 5,
      daoName: typeof core[0] === 'string' ? core[0] : '摸鱼散修',
      playerLevel: Number(core[1]) || 1,
      tribulationStage: Number(core[2]) || 0,
      highestTribulationStage:
        core.length > 34 ? Number(core[34]) || 0 : Number(core[2]) || 0,
      qi: decFromSaveValue(core[3], 0),
      stones: decFromSaveValue(core[4], 0),
      herbs: decFromSaveValue(core[5], 0),
      bagCapacity: Number(core[6]) || 24,
      totalKills: Number(core[7]) || 0,
      totalBossKills: Number(core[8]) || 0,
      totalSalvaged: Number(core[32]) || 0,
      totalForged: Number(core[33]) || 0,
      floor: Number(core[9]) || 1,
      maxFloor: Number(core[10]) || 1,
      wave: Number(core[11]) || 1,
      autoAdvance: Boolean(flags & 1),
      bossRush: Boolean(flags & 1024),
      autoBreakthrough: Boolean(flags & 2),
      soundEnabled: Boolean(flags & 4),
      powerSaver: Boolean(flags & 256),
      autoSalvage: {
        enabled: Boolean(flags & 8),
        maxRarity: Number.isFinite(maxRarity) ? maxRarity : 2,
        salvageLowerPower: Boolean(flags & 16),
        keepSets: Boolean(flags & 32),
        keepHigherPower: Boolean(flags & 64),
        salvageReplacedOnEquip: Boolean(flags & 128),
      },
      trialMode,
      numberFormat,
      mainRoot,
      forgeWishSet,
      ascensionCount: Number(core[18]) || 0,
      ascensionPoints: Number(core[19]) || 0,
      ascensionBestFloor: Number(core[20]) || 0,
      ascensionBracketUsed: core.length > 35 ? Number(core[35]) || 0 : 0,
      ascensionBracketFloor:
        core.length > 36 ? Number(core[36]) || 0 : Number(core[20]) || 0,
      chaosInfusion: Number(core[21]) || 0,
      migrationTalentBonus: Number(core[22]) || 0,
      towerCleared: Number(core[23]) || 0,
      herbCleared: Number(core[24]) || 0,
      swordCleared: Number(core[25]) || 0,
      huntCleared: Number(core[26]) || 0,
      breakthroughFailStreak: Number(core[27]) || 0,
      pityMid: Number(core[28]) || 0,
      pityHigh: Number(core[29]) || 0,
      lastSavedAt: lastSavedSec * 1000,
      createdAt: createdSec * 1000,
      slotEnhance,
      skills,
      equippedSkills,
      roots,
      pets,
      activePets,
      activePet: activePets[0] ?? null,
      pills,
      bestiary,
      talentNodes: decodeTalentBitset(talentBits),
      equipped,
      bag,
      activeSkin,
      unlockedSkins,
      achievements,
      redeemedCodes,
      daoHeart,
      loadoutPreset,
      stealthSeconds,
      stealthActions,
      ...worldFields,
    };
  } catch {
    return null;
  }
}
