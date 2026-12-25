import { computeBestiarySummary } from './bestiary';
import { getAllocatedNodeCount } from './talents';
import type { PlayerSkinId, SaveData } from './types';

export type SkinBackFormation =
  | 'sword_fan'
  | 'orbit_halo'
  | 'crossed_guard'
  | 'crystal_ring'
  | 'war_arsenal'
  | 'bell_chime'
  | 'constellation_orbit'
  | 'scythe_orbit'
  | 'taiji_wheel';

export type SkinAttackStyle =
  | 'sword_qi'
  | 'jindan_seal'
  | 'demon_cleave'
  | 'ice_volley'
  | 'flame_halberd'
  | 'jade_claw'
  | 'astral_spear'
  | 'blood_scythe'
  | 'taiji_ring';

export interface PlayerSkinDef {
  id: PlayerSkinId;
  name: string;
  title: string;
  spriteKey: string;
  weaponKey: `weapon_${PlayerSkinId}`;
  weaponName: string;
  attackLabel: string;
  backFormation: SkinBackFormation;
  attackStyle: SkinAttackStyle;
  /** 武器原图朝向修正：'diag45' 为右上 45° 斜置武器，'round' 为圆形旋转法宝，'upright' 为竖直悬垂法器 */
  weaponOrientation: 'diag45' | 'round' | 'upright';
  swordColor: string;
  swordGlow: string;
  unlockDesc: string;
  unlockAchievementId?: string;
}

export const PLAYER_SKIN_ORDER: PlayerSkinId[] = [
  'default',
  'jindan_dao',
  'tower_slayer',
  'sword_ancestor',
  'hunt_warlord',
  'beast_sovereign',
  'astral_monarch',
  'asura_blood',
  'primordial_lord',
];

export const PLAYER_SKINS: Record<PlayerSkinId, PlayerSkinDef> = {
  default: {
    id: 'default',
    name: '青衫剑修',
    title: '初入仙途',
    spriteKey: 'player',
    weaponKey: 'weapon_default',
    weaponName: '青莲飞剑',
    attackLabel: '青莲剑气',
    backFormation: 'sword_fan',
    attackStyle: 'sword_qi',
    weaponOrientation: 'diag45',
    swordColor: '#68f0cf',
    swordGlow: '#4eb89d',
    unlockDesc: '初始法相',
  },
  jindan_dao: {
    id: 'jindan_dao',
    name: '金丹道尊',
    title: '凝丹证道',
    spriteKey: 'player_jindan_dao',
    weaponKey: 'weapon_jindan_dao',
    weaponName: '金丹八卦印',
    attackLabel: '金丹符印',
    backFormation: 'orbit_halo',
    attackStyle: 'jindan_seal',
    weaponOrientation: 'round',
    swordColor: '#ffe078',
    swordGlow: '#e5ae4d',
    unlockDesc: '达成成就「道行二百」',
    unlockAchievementId: 'ach_lv_200',
  },
  tower_slayer: {
    id: 'tower_slayer',
    name: '镇魔剑仙',
    title: '镇妖伏魔',
    spriteKey: 'player_tower_slayer',
    weaponKey: 'weapon_tower_slayer',
    weaponName: '镇魔重刃',
    attackLabel: '镇魔重劈',
    backFormation: 'crossed_guard',
    attackStyle: 'demon_cleave',
    weaponOrientation: 'diag45',
    swordColor: '#ff7b9c',
    swordGlow: '#e84870',
    unlockDesc: '达成成就「镇妖六重」',
    unlockAchievementId: 'ach_tower_6',
  },
  sword_ancestor: {
    id: 'sword_ancestor',
    name: '太虚剑祖',
    title: '万剑归心',
    spriteKey: 'player_sword_ancestor',
    weaponKey: 'weapon_sword_ancestor',
    weaponName: '太虚冰晶剑',
    attackLabel: '冰晶剑阵',
    backFormation: 'crystal_ring',
    attackStyle: 'ice_volley',
    weaponOrientation: 'diag45',
    swordColor: '#74e4ff',
    swordGlow: '#3fa9f5',
    unlockDesc: '达成成就「四碑留名」',
    unlockAchievementId: 'ach_sword_4',
  },
  hunt_warlord: {
    id: 'hunt_warlord',
    name: '洪荒战尊',
    title: '焚天猎神',
    spriteKey: 'player_hunt_warlord',
    weaponKey: 'weapon_hunt_warlord',
    weaponName: '焚天龙戟',
    attackLabel: '焚天戟芒',
    backFormation: 'war_arsenal',
    attackStyle: 'flame_halberd',
    weaponOrientation: 'diag45',
    swordColor: '#ff9852',
    swordGlow: '#e85d2a',
    unlockDesc: '达成成就「洪荒三阶」',
    unlockAchievementId: 'ach_hunt_3',
  },
  beast_sovereign: {
    id: 'beast_sovereign',
    name: '万妖共主',
    title: '百兽俯首',
    spriteKey: 'player_beast_sovereign',
    weaponKey: 'weapon_beast_sovereign',
    weaponName: '青灵御兽铃',
    attackLabel: '万妖灵爪',
    backFormation: 'bell_chime',
    attackStyle: 'jade_claw',
    weaponOrientation: 'upright',
    swordColor: '#7ef5a8',
    swordGlow: '#3bc974',
    unlockDesc: '达成成就「百妖图录」',
    unlockAchievementId: 'ach_bestiary_100',
  },
  astral_monarch: {
    id: 'astral_monarch',
    name: '周天星君',
    title: '星海执掌',
    spriteKey: 'player_astral_monarch',
    weaponKey: 'weapon_astral_monarch',
    weaponName: '紫微星矛',
    attackLabel: '星矛贯虹',
    backFormation: 'constellation_orbit',
    attackStyle: 'astral_spear',
    weaponOrientation: 'diag45',
    swordColor: '#cca0ff',
    swordGlow: '#9564e8',
    unlockDesc: '达成成就「星海百宿」',
    unlockAchievementId: 'ach_stars_120',
  },
  asura_blood: {
    id: 'asura_blood',
    name: '血海修罗',
    title: '万煞剑魔',
    spriteKey: 'player_asura_blood',
    weaponKey: 'weapon_asura_blood',
    weaponName: '修罗血镰',
    attackLabel: '血镰双斩',
    backFormation: 'scythe_orbit',
    attackStyle: 'blood_scythe',
    weaponOrientation: 'diag45',
    swordColor: '#ff5266',
    swordGlow: '#c92238',
    unlockDesc: '达成成就「妖界公敌」',
    unlockAchievementId: 'ach_kills_10k',
  },
  primordial_lord: {
    id: 'primordial_lord',
    name: '鸿蒙道主',
    title: '太初无极',
    spriteKey: 'player_primordial_lord',
    weaponKey: 'weapon_primordial_lord',
    weaponName: '鸿蒙太极轮',
    attackLabel: '太极道轮',
    backFormation: 'taiji_wheel',
    attackStyle: 'taiji_ring',
    weaponOrientation: 'round',
    swordColor: '#a8fff8',
    swordGlow: '#5ce6d8',
    unlockDesc: '达成成就「梅开三度」',
    unlockAchievementId: 'ach_primordial_path',
  },
};

export type AchievementCategory = 'realm' | 'floor' | 'trial' | 'bestiary' | 'talent' | 'slay';

export interface AchievementDef {
  id: string;
  name: string;
  category: AchievementCategory;
  desc: string;
  target: number;
  getCurrent: (save: SaveData) => number;
  rewardSkinId?: PlayerSkinId;
}

function countUnlockedBestiary(save: SaveData): number {
  return computeBestiarySummary(save).unlockedCount;
}

function bestEverFloor(save: SaveData): number {
  return Math.max(save.maxFloor, save.ascensionBestFloor ?? 0);
}

export const ACHIEVEMENTS: AchievementDef[] = [
  // 境界与道行
  { id: 'ach_lv_50', name: '带薪摸鱼', category: 'realm', desc: '道行等级达到 Lv.50（上班挂机第一天）', target: 50, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_200', name: '道行二百', category: 'realm', desc: '道行等级达到 Lv.200', target: 200, getCurrent: (s) => s.playerLevel, rewardSkinId: 'jindan_dao' },
  { id: 'ach_lv_900', name: '筑基大成', category: 'realm', desc: '道行等级达到 Lv.900（踏入筑基境）', target: 900, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_3600', name: '上班成仙', category: 'realm', desc: '道行等级达到 Lv.3600（老板以为你在做报表）', target: 3600, getCurrent: (s) => s.playerLevel },

  // 推层探索（取当前最高层与飞升历史最高层较大值，避免兵解重置进度条与旧档漏发）
  { id: 'ach_floor_50', name: '踏破五十重', category: 'floor', desc: '秘境最高抵达第 50 层', target: 50, getCurrent: bestEverFloor },
  { id: 'ach_floor_280', name: '公费旅游', category: 'floor', desc: '秘境最高抵达第 280 层（遍览二十八大秘境）', target: 280, getCurrent: bestEverFloor },
  { id: 'ach_floor_1000', name: '千层问道', category: 'floor', desc: '秘境最高抵达第 1000 层', target: 1000, getCurrent: bestEverFloor },
  { id: 'ach_floor_1500', name: '登临千五', category: 'floor', desc: '秘境最高抵达第 1500 层', target: 1500, getCurrent: bestEverFloor },
  { id: 'ach_floor_5000', name: '山顶洞人', category: 'floor', desc: '秘境最高抵达第 5000 层（上面风好大）', target: 5000, getCurrent: bestEverFloor },

  // 四大历练
  { id: 'ach_tower_1', name: '初登镇妖塔', category: 'trial', desc: '通关镇妖塔第 1 重', target: 1, getCurrent: (s) => s.towerCleared ?? 0 },
  { id: 'ach_tower_6', name: '镇妖六重', category: 'trial', desc: '通关镇妖塔第 6 重', target: 6, getCurrent: (s) => s.towerCleared ?? 0, rewardSkinId: 'tower_slayer' },
  { id: 'ach_tower_12', name: '妖塔包租公', category: 'trial', desc: '通关镇妖塔全部 12 重', target: 12, getCurrent: (s) => s.towerCleared ?? 0 },
  { id: 'ach_herb_5', name: '当饭磕丹', category: 'trial', desc: '通关灵药秘境第 5 阶', target: 5, getCurrent: (s) => s.herbCleared ?? 0 },
  { id: 'ach_sword_4', name: '四碑留名', category: 'trial', desc: '通关古剑试炼第 4 碑', target: 4, getCurrent: (s) => s.swordCleared ?? 0, rewardSkinId: 'sword_ancestor' },
  { id: 'ach_hunt_3', name: '洪荒三阶', category: 'trial', desc: '通关洪荒猎场第 3 阶', target: 3, getCurrent: (s) => s.huntCleared ?? 0, rewardSkinId: 'hunt_warlord' },

  // 万妖图鉴
  { id: 'ach_bestiary_30', name: '山海见闻', category: 'bestiary', desc: '万妖图鉴收录 30 种妖兽', target: 30, getCurrent: countUnlockedBestiary },
  { id: 'ach_bestiary_100', name: '百妖图录', category: 'bestiary', desc: '万妖图鉴收录 100 种妖兽', target: 100, getCurrent: countUnlockedBestiary, rewardSkinId: 'beast_sovereign' },
  { id: 'ach_bestiary_175', name: '山海经作者', category: 'bestiary', desc: '万妖图鉴收录 175 种妖兽', target: 175, getCurrent: countUnlockedBestiary },

  // 道果星图与兵解
  { id: 'ach_ascend_1', name: '飞升是骗局', category: 'talent', desc: '完成首次兵解飞升（怎么从第 1 层重新开始了？）', target: 1, getCurrent: (s) => s.ascensionCount ?? 0 },
  { id: 'ach_stars_120', name: '星海百宿', category: 'talent', desc: '道果星图累计点亮 120 颗星辰', target: 120, getCurrent: (s) => getAllocatedNodeCount(s), rewardSkinId: 'astral_monarch' },
  { id: 'ach_stars_300', name: '强迫症福音', category: 'talent', desc: '道果星图累计点亮 300 颗星辰', target: 300, getCurrent: (s) => getAllocatedNodeCount(s) },
  {
    id: 'ach_primordial_path',
    name: '梅开三度',
    category: 'talent',
    desc: '完成 3 次兵解飞升（明知是坑还要跳）',
    target: 3,
    getCurrent: (s) => s.ascensionCount ?? 0,
    rewardSkinId: 'primordial_lord',
  },

  // 斩妖除魔
  { id: 'ach_kills_1k', name: '斩妖千数', category: 'slay', desc: '累计斩杀 1,000 只妖兽', target: 1000, getCurrent: (s) => s.totalKills },
  { id: 'ach_kills_10k', name: '妖界公敌', category: 'slay', desc: '累计斩杀 10,000 只妖兽', target: 10000, getCurrent: (s) => s.totalKills, rewardSkinId: 'asura_blood' },
  { id: 'ach_boss_500', name: '妖王质检员', category: 'slay', desc: '累计斩杀 500 尊妖王与首领', target: 500, getCurrent: (s) => s.totalBossKills },
];

/** 存档位图顺序仅追加不重排，保证历史存档码与新成就 100% 兼容 */
export const ACHIEVEMENT_ORDER: string[] = [
  'ach_lv_50',
  'ach_lv_200',
  'ach_lv_900',
  'ach_lv_3600',
  'ach_floor_50',
  'ach_floor_280',
  'ach_floor_1000',
  'ach_floor_5000',
  'ach_tower_1',
  'ach_tower_6',
  'ach_tower_12',
  'ach_herb_5',
  'ach_sword_4',
  'ach_hunt_3',
  'ach_bestiary_30',
  'ach_bestiary_100',
  'ach_bestiary_175',
  'ach_ascend_1',
  'ach_stars_120',
  'ach_stars_300',
  'ach_primordial_path',
  'ach_kills_1k',
  'ach_kills_10k',
  'ach_boss_500',
  'ach_floor_1500',
];

export function getPlayerSkin(skinId?: PlayerSkinId | null): PlayerSkinDef {
  if (skinId && PLAYER_SKINS[skinId]) return PLAYER_SKINS[skinId];
  return PLAYER_SKINS.default;
}

/** 每解锁 1 套皮肤永久叠加 +3% 全攻血独立收藏倍率（解锁即生效，自由换装不锁死外观） */
export function getSkinCollectionBonus(save: SaveData): {
  unlockedCount: number;
  totalSkins: number;
  dmgHpMult: number;
  achievementCount: number;
  totalAchievements: number;
} {
  const skinSet = new Set<PlayerSkinId>(save.unlockedSkins ?? ['default']);
  skinSet.add('default');
  const unlockedCount = skinSet.size;
  const achCount = (save.achievements ?? []).length;
  // 初始青衫剑修不计额外，每多解锁 1 套成就皮肤 +3%，额外每 4 个成就 +1% 收益/攻血收藏感
  const extraSkins = Math.max(0, unlockedCount - 1);
  const dmgHpMult = 1 + extraSkins * 0.03 + Math.floor(achCount / 4) * 0.015;
  return {
    unlockedCount,
    totalSkins: PLAYER_SKIN_ORDER.length,
    dmgHpMult,
    achievementCount: achCount,
    totalAchievements: ACHIEVEMENTS.length,
  };
}

/** 扫描并单调解锁已满足条件的成就与法相皮肤（永不倒扣） */
export function evaluateAchievementsAndSkins(save: SaveData): {
  newlyUnlockedAchievements: AchievementDef[];
  newlyUnlockedSkins: PlayerSkinDef[];
} {
  if (!Array.isArray(save.achievements)) save.achievements = [];
  if (!Array.isArray(save.unlockedSkins)) save.unlockedSkins = ['default'];
  if (!save.unlockedSkins.includes('default')) save.unlockedSkins.unshift('default');

  const achSet = new Set(save.achievements);
  const skinSet = new Set<PlayerSkinId>(save.unlockedSkins);
  const newlyUnlockedAchievements: AchievementDef[] = [];
  const newlyUnlockedSkins: PlayerSkinDef[] = [];

  for (const ach of ACHIEVEMENTS) {
    const reached = ach.getCurrent(save) >= ach.target;
    if (reached && !achSet.has(ach.id)) {
      achSet.add(ach.id);
      save.achievements.push(ach.id);
      newlyUnlockedAchievements.push(ach);
    }
    if ((reached || achSet.has(ach.id)) && ach.rewardSkinId && !skinSet.has(ach.rewardSkinId)) {
      skinSet.add(ach.rewardSkinId);
      save.unlockedSkins.push(ach.rewardSkinId);
      newlyUnlockedSkins.push(PLAYER_SKINS[ach.rewardSkinId]);
    }
  }

  // 防御性校验：保证 activeSkin 已解锁
  if (!save.activeSkin || !skinSet.has(save.activeSkin)) {
    save.activeSkin = 'default';
  }

  return { newlyUnlockedAchievements, newlyUnlockedSkins };
}
