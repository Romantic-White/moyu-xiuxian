import { ACTIVE_SKILL_ORDER, BASE_BAG_CAPACITY, MAX_BAG_CAPACITY, MAX_EQUIPPED_SKILLS } from './data';
import { createStarterWeapon } from './loot';
import type { ActiveSkillId, RarityId, SaveData } from './types';

const STORAGE_KEY = 'moyu_xiuxian_save_v1';

export function createInitialSave(): SaveData {
  const now = Date.now();
  return {
    version: 3,
    daoName: '摸鱼散修',
    playerLevel: 1,
    tribulationStage: 0,
    qi: 0,
    stones: 50,
    herbs: 6,
    bagCapacity: BASE_BAG_CAPACITY,
    totalKills: 0,
    totalBossKills: 0,
    floor: 1,
    maxFloor: 1,
    wave: 1,
    autoAdvance: true,
    autoBreakthrough: false,
    autoSalvageRarity: -1,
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
      spirit_focus: 1,
      iron_body: 0,
    },
    equippedSkills: ['sword_slash'],
    roots: {
      metal: 0,
      wood: 0,
      water: 0,
      fire: 0,
      earth: 0,
    },
    pets: {
      crane: 0,
      fox: 0,
      turtle: 0,
      dragon: 0,
    },
    activePet: null,
    pills: {
      peiyuan: 0,
      juqi: 0,
      xisui: 0,
      wudao: 0,
    },
    pityMid: 0,
    pityHigh: 0,
    soundEnabled: false,
    numberFormat: 'zh',
    lastSavedAt: now,
    createdAt: now,
  };
}

function sanitizeSave(raw: unknown): SaveData {
  const fresh = createInitialSave();
  if (!raw || typeof raw !== 'object') return fresh;
  const obj = raw as Record<string, unknown>;
  const isLegacyV1 = obj.version === 1;

  const rawBag = Array.isArray(obj.bag) ? (obj.bag as SaveData['bag']) : [];
  const migratedBag = rawBag.slice(0, MAX_BAG_CAPACITY).map((it) => ({
    ...it,
    rarity: Math.max(0, Math.min(8, Math.floor(Number(it.rarity) || 0))) as RarityId,
    itemLevel: Math.max(1, Math.floor(Number(it.itemLevel) || 1)),
    locked: isLegacyV1 ? false : Boolean(it.locked),
  }));

  const rawCap = Number(obj.bagCapacity);
  const computedCap =
    Number.isFinite(rawCap) && rawCap >= BASE_BAG_CAPACITY
      ? Math.min(MAX_BAG_CAPACITY, Math.floor(rawCap))
      : Math.min(MAX_BAG_CAPACITY, Math.max(BASE_BAG_CAPACITY, Math.ceil(migratedBag.length / 8) * 8));

  const mergedSkills: SaveData['skills'] = {
    ...fresh.skills,
    ...((obj.skills as Partial<SaveData['skills']>) ?? {}),
  };

  const rawEqSkills = Array.isArray(obj.equippedSkills)
    ? (obj.equippedSkills as ActiveSkillId[])
    : ACTIVE_SKILL_ORDER.filter((id) => (mergedSkills[id] ?? 0) > 0).slice(0, MAX_EQUIPPED_SKILLS);

  const validActiveSet = new Set<string>(ACTIVE_SKILL_ORDER);
  const equippedSkills: ActiveSkillId[] = [];
  for (const id of rawEqSkills) {
    if (validActiveSet.has(id) && (mergedSkills[id] ?? 0) > 0 && !equippedSkills.includes(id)) {
      equippedSkills.push(id);
    }
    if (equippedSkills.length >= MAX_EQUIPPED_SKILLS) break;
  }
  if (equippedSkills.length === 0 && mergedSkills.sword_slash > 0) {
    equippedSkills.push('sword_slash');
  }

  const rawPlayerLv = Number(obj.playerLevel);
  const legacyRealmTier = Math.max(0, Math.floor(Number(obj.realmTier) || 0));
  const playerLevel =
    Number.isFinite(rawPlayerLv) && rawPlayerLv >= 1
      ? Math.floor(rawPlayerLv)
      : Math.max(1, legacyRealmTier * 5 + 1);
  // 与每 100 级一次阶段渡劫对齐（0~99 => 0, 100~199 => 1, ..., 2700+ => 27）
  const tribulationStage = Math.min(27, Math.floor(playerLevel / 100));

  const merged: SaveData = {
    ...fresh,
    ...(obj as Partial<SaveData>),
    version: 3,
    playerLevel,
    tribulationStage,
    bagCapacity: computedCap,
    equipped: {
      ...fresh.equipped,
      ...((obj.equipped as Partial<SaveData['equipped']>) ?? {}),
    },
    slotEnhance: {
      ...fresh.slotEnhance,
      ...((obj.slotEnhance as Partial<SaveData['slotEnhance']>) ?? {}),
    },
    skills: mergedSkills,
    equippedSkills,
    roots: {
      ...fresh.roots,
      ...((obj.roots as Partial<SaveData['roots']>) ?? {}),
    },
    pets: {
      ...fresh.pets,
      ...((obj.pets as Partial<SaveData['pets']>) ?? {}),
    },
    pills: {
      ...fresh.pills,
      ...((obj.pills as Partial<SaveData['pills']>) ?? {}),
    },
    bag: migratedBag,
    pityMid: Math.max(0, Math.floor(Number(obj.pityMid ?? obj.pityEpic ?? 0) || 0)),
    pityHigh: Math.max(0, Math.floor(Number(obj.pityHigh ?? obj.pityLegend ?? 0) || 0)),
  };

  merged.floor = Math.max(1, Math.floor(Number(merged.floor) || 1));
  merged.maxFloor = Math.max(merged.floor, Math.floor(Number(merged.maxFloor) || 1));
  merged.wave = Math.max(1, Math.min(5, Math.floor(Number(merged.wave) || 1)));
  merged.qi = Math.max(0, Number(merged.qi) || 0);
  merged.stones = Math.max(0, Math.floor(Number(merged.stones) || 0));
  merged.herbs = Math.max(0, Math.floor(Number(merged.herbs ?? fresh.herbs) || 0));
  merged.numberFormat =
    obj.numberFormat === 'en' || obj.numberFormat === 'sci' || obj.numberFormat === 'zh'
      ? obj.numberFormat
      : 'zh';
  merged.lastSavedAt = Number(merged.lastSavedAt) || Date.now();
  return merged;
}

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return createInitialSave();
  }
}

export function writeSave(save: SaveData): void {
  try {
    save.lastSavedAt = Date.now();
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
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `MOYU3:${btoa(binary)}`;
}

export function importSaveCode(code: string): SaveData | null {
  try {
    const trimmed = code.trim();
    const payload =
      trimmed.startsWith('MOYU3:') || trimmed.startsWith('MOYU2:') || trimmed.startsWith('MOYU1:')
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
      (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3)
    ) {
      return null;
    }
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}
