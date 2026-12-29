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
  weaponKey: `weapon_${string}`;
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
  /** 隐藏限定皮肤：未解锁时在「道尊法相」列表与总计数中完全不可见，仅通过专属兑换码等途径解锁后展示 */
  hidden?: boolean;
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
  'friend_linglin',
  'friend_qi777',
  'friend_yandiancan',
  'friend_layu',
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
  friend_linglin: {
    id: 'friend_linglin',
    name: '灵麟',
    title: '冬日瞬影',
    spriteKey: 'player_friend_linglin',
    weaponKey: 'weapon_friend_linglin',
    weaponName: '灵影镜匣',
    attackLabel: '冰镜闪影',
    backFormation: 'crystal_ring',
    attackStyle: 'ice_volley',
    weaponOrientation: 'upright',
    swordColor: '#78d8ff',
    swordGlow: '#ff7aa8',
    unlockDesc: '挚友专属兑换码限定法相',
    hidden: true,
  },
  friend_qi777: {
    id: 'friend_qi777',
    name: 'Qi777',
    title: '向阳圣犬',
    spriteKey: 'player_friend_qi777',
    weaponKey: 'weapon_friend_qi777',
    weaponName: '向阳灵葵',
    attackLabel: '烈阳葵轮',
    backFormation: 'orbit_halo',
    attackStyle: 'jindan_seal',
    weaponOrientation: 'round',
    swordColor: '#ffd84a',
    swordGlow: '#d96bff',
    unlockDesc: '挚友专属兑换码限定法相',
    hidden: true,
  },
  friend_yandiancan: {
    id: 'friend_yandiancan',
    name: '焰靛燦',
    title: '幽影敲魂',
    spriteKey: 'player_friend_yandiancan',
    weaponKey: 'weapon_friend_yandiancan',
    weaponName: '镇妖木槌',
    attackLabel: '幽影重槌',
    backFormation: 'crossed_guard',
    attackStyle: 'demon_cleave',
    weaponOrientation: 'diag45',
    swordColor: '#ffe066',
    swordGlow: '#9d5cff',
    unlockDesc: '挚友专属兑换码限定法相',
    hidden: true,
  },
  friend_layu: {
    id: 'friend_layu',
    name: '柆雨',
    title: '绯樱传讯',
    spriteKey: 'player_friend_layu',
    weaponKey: 'weapon_friend_layu',
    weaponName: '传讯玉简',
    attackLabel: '绯樱灵讯',
    backFormation: 'constellation_orbit',
    attackStyle: 'astral_spear',
    weaponOrientation: 'upright',
    swordColor: '#ff8fb8',
    swordGlow: '#e84d78',
    unlockDesc: '挚友专属兑换码限定法相',
    hidden: true,
  },
};

export type AchievementCategory = 'realm' | 'floor' | 'trial' | 'bestiary' | 'talent' | 'slay' | 'cultivate';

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

function countMasteredBestiary(save: SaveData, killThreshold = 100): number {
  let count = 0;
  for (const val of Object.values(save.bestiary ?? {})) {
    if ((val ?? 0) >= killThreshold) count += 1;
  }
  return count;
}

function sumValues(record?: Record<string, number> | null): number {
  if (!record) return 0;
  let total = 0;
  for (const val of Object.values(record)) {
    if (Number.isFinite(val) && val > 0) total += val;
  }
  return total;
}

function countUnlockedPets(save: SaveData): number {
  let count = 0;
  for (const lv of Object.values(save.pets ?? {})) {
    if ((lv ?? 0) > 0) count += 1;
  }
  return count;
}

function bestEverFloor(save: SaveData): number {
  return Math.max(save.maxFloor, save.ascensionBestFloor ?? 0);
}

export const ACHIEVEMENTS: AchievementDef[] = [
  // 境界与道行（10项）
  { id: 'ach_lv_50', name: '带薪摸鱼', category: 'realm', desc: '道行等级达到 Lv.50（上班挂机第一天）', target: 50, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_200', name: '道行二百', category: 'realm', desc: '道行等级达到 Lv.200', target: 200, getCurrent: (s) => s.playerLevel, rewardSkinId: 'jindan_dao' },
  { id: 'ach_lv_500', name: '摸鱼老油条', category: 'realm', desc: '道行等级达到 Lv.500（熟能生巧，键盘敲得飞起）', target: 500, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_900', name: '筑基大成', category: 'realm', desc: '道行等级达到 Lv.900（踏入筑基境）', target: 900, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_1800', name: '元婴出窍', category: 'realm', desc: '道行等级达到 Lv.1800（肉身工位坐，元神已飞天）', target: 1800, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_3600', name: '上班成仙', category: 'realm', desc: '道行等级达到 Lv.3600（老板以为你在做报表）', target: 3600, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_10000', name: '万载道祖', category: 'realm', desc: '道行等级达到 Lv.10000（一代道祖，全服仰望）', target: 10000, getCurrent: (s) => s.playerLevel },
  { id: 'ach_lv_50000', name: '岁月史书', category: 'realm', desc: '道行等级达到 Lv.50000（凡尘沧海桑田，唯我长存）', target: 50000, getCurrent: (s) => s.playerLevel },
  { id: 'ach_trib_10', name: '避雷针本针', category: 'realm', desc: '累计成功渡过 10 次天劫突破', target: 10, getCurrent: (s) => Math.max(s.tribulationStage ?? 0, s.highestTribulationStage ?? 0) },
  { id: 'ach_trib_50', name: '天雷当搓澡', category: 'realm', desc: '累计成功渡过 50 次天劫突破（雷劫来了都不带躲的）', target: 50, getCurrent: (s) => Math.max(s.tribulationStage ?? 0, s.highestTribulationStage ?? 0) },

  // 推层探索（9项，取当前最高层与飞升历史最高层较大值，避免兵解重置进度条与旧档漏发）
  { id: 'ach_floor_50', name: '踏破五十重', category: 'floor', desc: '秘境最高抵达第 50 层', target: 50, getCurrent: bestEverFloor },
  { id: 'ach_floor_150', name: '秘境常客', category: 'floor', desc: '秘境最高抵达第 150 层', target: 150, getCurrent: bestEverFloor },
  { id: 'ach_floor_280', name: '公费旅游', category: 'floor', desc: '秘境最高抵达第 280 层（遍览二十八大秘境）', target: 280, getCurrent: bestEverFloor },
  { id: 'ach_floor_500', name: '五百重天', category: 'floor', desc: '秘境最高抵达第 500 层', target: 500, getCurrent: bestEverFloor },
  { id: 'ach_floor_1000', name: '千层问道', category: 'floor', desc: '秘境最高抵达第 1000 层', target: 1000, getCurrent: bestEverFloor },
  { id: 'ach_floor_1500', name: '登临千五', category: 'floor', desc: '秘境最高抵达第 1500 层', target: 1500, getCurrent: bestEverFloor },
  { id: 'ach_floor_3000', name: '三千大世界', category: 'floor', desc: '秘境最高抵达第 3000 层', target: 3000, getCurrent: bestEverFloor },
  { id: 'ach_floor_5000', name: '山顶洞人', category: 'floor', desc: '秘境最高抵达第 5000 层（上面风好大）', target: 5000, getCurrent: bestEverFloor },
  { id: 'ach_floor_10000', name: '万层通天', category: 'floor', desc: '秘境最高抵达第 10000 层（直破苍穹）', target: 10000, getCurrent: bestEverFloor },

  // 四大历练（13项）
  { id: 'ach_tower_1', name: '初登镇妖塔', category: 'trial', desc: '通关镇妖塔第 1 重', target: 1, getCurrent: (s) => s.towerCleared ?? 0 },
  { id: 'ach_tower_6', name: '镇妖六重', category: 'trial', desc: '通关镇妖塔第 6 重', target: 6, getCurrent: (s) => s.towerCleared ?? 0, rewardSkinId: 'tower_slayer' },
  { id: 'ach_tower_12', name: '妖塔包租公', category: 'trial', desc: '通关镇妖塔全部 12 重', target: 12, getCurrent: (s) => s.towerCleared ?? 0 },
  { id: 'ach_tower_25', name: '无尽镇妖尊', category: 'trial', desc: '通关无尽镇妖塔第 25 重', target: 25, getCurrent: (s) => s.towerCleared ?? 0 },
  { id: 'ach_herb_1', name: '采药小童', category: 'trial', desc: '通关灵药秘境第 1 阶', target: 1, getCurrent: (s) => s.herbCleared ?? 0 },
  { id: 'ach_herb_5', name: '当饭磕丹', category: 'trial', desc: '通关灵药秘境第 5 阶', target: 5, getCurrent: (s) => s.herbCleared ?? 0 },
  { id: 'ach_herb_12', name: '百草药仙', category: 'trial', desc: '通关灵药秘境第 12 阶（全仙界灵草都被你薅秃了）', target: 12, getCurrent: (s) => s.herbCleared ?? 0 },
  { id: 'ach_sword_1', name: '初试剑碑', category: 'trial', desc: '通关古剑试炼第 1 碑', target: 1, getCurrent: (s) => s.swordCleared ?? 0 },
  { id: 'ach_sword_4', name: '四碑留名', category: 'trial', desc: '通关古剑试炼第 4 碑', target: 4, getCurrent: (s) => s.swordCleared ?? 0, rewardSkinId: 'sword_ancestor' },
  { id: 'ach_sword_12', name: '万剑问心', category: 'trial', desc: '通关古剑试炼第 12 碑', target: 12, getCurrent: (s) => s.swordCleared ?? 0 },
  { id: 'ach_hunt_1', name: '初入洪荒', category: 'trial', desc: '通关洪荒猎场第 1 阶', target: 1, getCurrent: (s) => s.huntCleared ?? 0 },
  { id: 'ach_hunt_3', name: '洪荒三阶', category: 'trial', desc: '通关洪荒猎场第 3 阶', target: 3, getCurrent: (s) => s.huntCleared ?? 0, rewardSkinId: 'hunt_warlord' },
  { id: 'ach_hunt_12', name: '洪荒狩神', category: 'trial', desc: '通关洪荒猎场第 12 阶', target: 12, getCurrent: (s) => s.huntCleared ?? 0 },

  // 万妖图鉴（7项）
  { id: 'ach_bestiary_15', name: '妖界萌新', category: 'bestiary', desc: '万妖图鉴收录 15 种妖兽', target: 15, getCurrent: countUnlockedBestiary },
  { id: 'ach_bestiary_30', name: '山海见闻', category: 'bestiary', desc: '万妖图鉴收录 30 种妖兽', target: 30, getCurrent: countUnlockedBestiary },
  { id: 'ach_bestiary_60', name: '博物道人', category: 'bestiary', desc: '万妖图鉴收录 60 种妖兽', target: 60, getCurrent: countUnlockedBestiary },
  { id: 'ach_bestiary_100', name: '百妖图录', category: 'bestiary', desc: '万妖图鉴收录 100 种妖兽', target: 100, getCurrent: countUnlockedBestiary, rewardSkinId: 'beast_sovereign' },
  { id: 'ach_bestiary_175', name: '山海经作者', category: 'bestiary', desc: '万妖图鉴收录 175 种妖兽', target: 175, getCurrent: countUnlockedBestiary },
  { id: 'ach_bestiary_master_10', name: '熟面孔了', category: 'bestiary', desc: '10 种不同妖兽各自累计斩杀满 100 只', target: 10, getCurrent: (s) => countMasteredBestiary(s, 100) },
  { id: 'ach_bestiary_master_40', name: '妖族档案员', category: 'bestiary', desc: '40 种不同妖兽各自累计斩杀满 100 只', target: 40, getCurrent: (s) => countMasteredBestiary(s, 100) },

  // 道果星图与兵解（9项）
  { id: 'ach_ascend_1', name: '飞升是骗局', category: 'talent', desc: '完成首次兵解飞升（怎么从第 1 层重新开始了？）', target: 1, getCurrent: (s) => s.ascensionCount ?? 0 },
  { id: 'ach_primordial_path', name: '梅开三度', category: 'talent', desc: '完成 3 次兵解飞升（明知是坑还要跳）', target: 3, getCurrent: (s) => s.ascensionCount ?? 0, rewardSkinId: 'primordial_lord' },
  { id: 'ach_ascend_10', name: '轮回常客', category: 'talent', desc: '累计完成 10 次兵解飞升（孟婆都给你办了 VIP 卡）', target: 10, getCurrent: (s) => s.ascensionCount ?? 0 },
  { id: 'ach_ascend_25', name: '专业重开', category: 'talent', desc: '累计完成 25 次兵解飞升（重生之我在仙界刷星图）', target: 25, getCurrent: (s) => s.ascensionCount ?? 0 },
  { id: 'ach_stars_30', name: '初窥星海', category: 'talent', desc: '道果星图累计点亮 30 颗星辰', target: 30, getCurrent: (s) => getAllocatedNodeCount(s) },
  { id: 'ach_stars_120', name: '星海百宿', category: 'talent', desc: '道果星图累计点亮 120 颗星辰', target: 120, getCurrent: (s) => getAllocatedNodeCount(s), rewardSkinId: 'astral_monarch' },
  { id: 'ach_stars_300', name: '强迫症福音', category: 'talent', desc: '道果星图累计点亮 300 颗星辰', target: 300, getCurrent: (s) => getAllocatedNodeCount(s) },
  { id: 'ach_stars_600', name: '半壁星河', category: 'talent', desc: '道果星图累计点亮 600 颗星辰', target: 600, getCurrent: (s) => getAllocatedNodeCount(s) },
  { id: 'ach_stars_900', name: '满天繁星', category: 'talent', desc: '道果星图累计点亮 900 颗星辰（九环星海尽入囊中）', target: 900, getCurrent: (s) => getAllocatedNodeCount(s) },

  // 斩妖除魔（11项）
  { id: 'ach_kills_100', name: '小试牛刀', category: 'slay', desc: '累计斩杀 100 只妖兽', target: 100, getCurrent: (s) => s.totalKills },
  { id: 'ach_kills_1k', name: '斩妖千数', category: 'slay', desc: '累计斩杀 1,000 只妖兽', target: 1000, getCurrent: (s) => s.totalKills },
  { id: 'ach_kills_10k', name: '妖界公敌', category: 'slay', desc: '累计斩杀 10,000 只妖兽', target: 10000, getCurrent: (s) => s.totalKills, rewardSkinId: 'asura_blood' },
  { id: 'ach_kills_50k', name: '杀妖如割草', category: 'slay', desc: '累计斩杀 50,000 只妖兽', target: 50000, getCurrent: (s) => s.totalKills },
  { id: 'ach_kills_200k', name: '十里坡剑神', category: 'slay', desc: '累计斩杀 200,000 只妖兽（妖兽见你绕道走）', target: 200000, getCurrent: (s) => s.totalKills },
  { id: 'ach_kills_1m', name: '百万斩妖尊', category: 'slay', desc: '累计斩杀 1,000,000 只妖兽', target: 1000000, getCurrent: (s) => s.totalKills },
  { id: 'ach_boss_30', name: '初斩妖王', category: 'slay', desc: '累计斩杀 30 尊妖王与首领', target: 30, getCurrent: (s) => s.totalBossKills },
  { id: 'ach_boss_150', name: '妖王克星', category: 'slay', desc: '累计斩杀 150 尊妖王与首领', target: 150, getCurrent: (s) => s.totalBossKills },
  { id: 'ach_boss_500', name: '妖王质检员', category: 'slay', desc: '累计斩杀 500 尊妖王与首领', target: 500, getCurrent: (s) => s.totalBossKills },
  { id: 'ach_boss_2k', name: '斩王两千', category: 'slay', desc: '累计斩杀 2,000 尊妖王与首领', target: 2000, getCurrent: (s) => s.totalBossKills },
  { id: 'ach_boss_10k', name: '万王陨落', category: 'slay', desc: '累计斩杀 10,000 尊妖王与首领', target: 10000, getCurrent: (s) => s.totalBossKills },

  // 仙途养成（16项：丹药、灵根、淬炼、神通、灵兽、炼化、炼宝）
  { id: 'ach_pill_20', name: '丹药当糖豆', category: 'cultivate', desc: '累计炼服 20 枚各类仙丹', target: 20, getCurrent: (s) => sumValues(s.pills) },
  { id: 'ach_pill_200', name: '丹毒免疫', category: 'cultivate', desc: '累计炼服 200 枚各类仙丹（是药三分毒，但我全免疫）', target: 200, getCurrent: (s) => sumValues(s.pills) },
  { id: 'ach_pill_1000', name: '人形丹炉', category: 'cultivate', desc: '累计炼服 1,000 枚各类仙丹', target: 1000, getCurrent: (s) => sumValues(s.pills) },
  { id: 'ach_root_100', name: '灵根初成', category: 'cultivate', desc: '五行灵根总重数达到 100 重', target: 100, getCurrent: (s) => sumValues(s.roots) },
  { id: 'ach_root_1000', name: '五行流转', category: 'cultivate', desc: '五行灵根总重数达到 1,000 重', target: 1000, getCurrent: (s) => sumValues(s.roots) },
  { id: 'ach_root_10000', name: '先天道体', category: 'cultivate', desc: '五行灵根总重数达到 10,000 重', target: 10000, getCurrent: (s) => sumValues(s.roots) },
  { id: 'ach_enh_60', name: '打铁少年', category: 'cultivate', desc: '六大装备槽位总淬炼等级达到 +60', target: 60, getCurrent: (s) => sumValues(s.slotEnhance) },
  { id: 'ach_enh_600', name: '百炼神兵', category: 'cultivate', desc: '六大装备槽位总淬炼等级达到 +600', target: 600, getCurrent: (s) => sumValues(s.slotEnhance) },
  { id: 'ach_enh_5000', name: '千锤万凿', category: 'cultivate', desc: '六大装备槽位总淬炼等级达到 +5,000', target: 5000, getCurrent: (s) => sumValues(s.slotEnhance) },
  { id: 'ach_skill_300', name: '神通广大', category: 'cultivate', desc: '全部主动与被动功法总等级达到 300 级', target: 300, getCurrent: (s) => sumValues(s.skills) },
  { id: 'ach_pet_5', name: '灵兽饲养员', category: 'cultivate', desc: '累计解锁 5 只本命灵兽', target: 5, getCurrent: countUnlockedPets },
  { id: 'ach_pet_10', name: '御兽万灵主', category: 'cultivate', desc: '集齐全部 10 只本命灵兽（洞府快成动物园了）', target: 10, getCurrent: countUnlockedPets },
  { id: 'ach_salvage_100', name: '废品回收站', category: 'cultivate', desc: '累计炼化 100 件法宝装备', target: 100, getCurrent: (s) => s.totalSalvaged ?? 0 },
  { id: 'ach_salvage_2000', name: '破铜烂铁王', category: 'cultivate', desc: '累计炼化 2,000 件法宝装备（万物皆可化灵石）', target: 2000, getCurrent: (s) => s.totalSalvaged ?? 0 },
  { id: 'ach_forge_30', name: '炼宝学徒', category: 'cultivate', desc: '累计炼宝锻造 30 次', target: 30, getCurrent: (s) => s.totalForged ?? 0 },
  { id: 'ach_forge_300', name: '欧皇还是非酋', category: 'cultivate', desc: '累计炼宝锻造 300 次（下一发一定是大道套装！）', target: 300, getCurrent: (s) => s.totalForged ?? 0 },
  { id: 'ach_stealth_1', name: '表面写周报', category: 'cultivate', desc: '开启老板键潜修累计达 1 分钟（表面在加班，内心在成仙）', target: 60, getCurrent: (s) => Math.floor(s.stealthSeconds ?? 0) },
  { id: 'ach_stealth_2', name: '带薪渡劫', category: 'cultivate', desc: '在老板键伪装界面悄悄完成 1 次突破或换装', target: 1, getCurrent: (s) => Math.floor(s.stealthActions ?? 0) },
  { id: 'ach_stealth_3', name: '摸鱼大宗师', category: 'cultivate', desc: '开启老板键潜修累计达 30 分钟（年度优秀员工稳了）', target: 1800, getCurrent: (s) => Math.floor(s.stealthSeconds ?? 0) },
  // V0.8 世界体系成就（7项：本命法宝、真言铭道、秘境奇遇、洞府灵脉、天道誓约）
  { id: 'ach_artifact_lv_25', name: '器灵通玄', category: 'cultivate', desc: '本命法宝温养至 Lv.25（晋升「法宝」境）', target: 25, getCurrent: (s) => s.natalArtifact?.level ?? 0 },
  { id: 'ach_artifact_lv_100', name: '通天灵宝', category: 'cultivate', desc: '本命法宝温养至 Lv.100（祭炼出世间至宝）', target: 100, getCurrent: (s) => s.natalArtifact?.level ?? 0 },
  { id: 'ach_inscriptions_6', name: '真言铭道', category: 'cultivate', desc: '累计领悟 6 道法宝真言', target: 6, getCurrent: (s) => s.natalArtifact?.unlockedInscriptions?.length ?? 0 },
  { id: 'ach_encounter_10', name: '秘境奇缘', category: 'floor', desc: '累计完成 10 次秘境梦境奇遇', target: 10, getCurrent: (s) => s.totalEncounters ?? 0 },
  { id: 'ach_cave_vein_20', name: '洞天福地', category: 'cultivate', desc: '洞府灵脉温养至 Lv.20', target: 20, getCurrent: (s) => s.cave?.veinLevel ?? 0 },
  { id: 'ach_vow_1', name: '立誓问道', category: 'trial', desc: '完成 1 项天道誓约挑战', target: 1, getCurrent: (s) => s.completedVows?.length ?? 0 },
  { id: 'ach_vow_6', name: '六誓证道', category: 'trial', desc: '完成全部 6 项天道誓约挑战（逆天改命，万法归宗）', target: 6, getCurrent: (s) => s.completedVows?.length ?? 0 },
  // V1.0 开宗立派成就（3项）
  { id: 'ach_sect_founded', name: '开宗立派', category: 'cultivate', desc: '创立专属宗门，广收门徒问道长生', target: 1, getCurrent: (s) => (s.sect?.founded ? 1 : 0) },
  { id: 'ach_sect_laws_3', name: '掌教大成', category: 'cultivate', desc: '点亮 3 条宗门自动化法则，宗门运转如臂使指', target: 3, getCurrent: (s) => (s.sect?.founded ? (s.sect.laws?.length ?? 0) : 0) },
  { id: 'ach_sect_laws_all', name: '万法归一', category: 'cultivate', desc: '点亮全部 6 条宗门自动化法则，坐享仙界全自动挂机巅峰', target: 6, getCurrent: (s) => (s.sect?.founded ? (s.sect.laws?.length ?? 0) : 0) },
];

/** 存档位图顺序仅追加不重排，保证历史存档码与新成就 100% 兼容 */
export const ACHIEVEMENT_ORDER: string[] = [
  // 原 0..24 严格锁定不动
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
  // 新增 25..74 仅在末尾追加
  'ach_lv_500',
  'ach_lv_1800',
  'ach_lv_10000',
  'ach_lv_50000',
  'ach_trib_10',
  'ach_trib_50',
  'ach_floor_150',
  'ach_floor_500',
  'ach_floor_3000',
  'ach_floor_10000',
  'ach_tower_25',
  'ach_herb_1',
  'ach_herb_12',
  'ach_sword_1',
  'ach_sword_12',
  'ach_hunt_1',
  'ach_hunt_12',
  'ach_bestiary_15',
  'ach_bestiary_60',
  'ach_bestiary_master_10',
  'ach_bestiary_master_40',
  'ach_ascend_10',
  'ach_ascend_25',
  'ach_stars_30',
  'ach_stars_600',
  'ach_stars_900',
  'ach_kills_100',
  'ach_kills_50k',
  'ach_kills_200k',
  'ach_kills_1m',
  'ach_boss_30',
  'ach_boss_150',
  'ach_boss_2k',
  'ach_boss_10k',
  'ach_pill_20',
  'ach_pill_200',
  'ach_pill_1000',
  'ach_root_100',
  'ach_root_1000',
  'ach_root_10000',
  'ach_enh_60',
  'ach_enh_600',
  'ach_enh_5000',
  'ach_skill_300',
  'ach_pet_5',
  'ach_pet_10',
  'ach_salvage_100',
  'ach_salvage_2000',
  'ach_forge_30',
  'ach_forge_300',
  // V0.7 摸鱼潜修成就（仅末尾追加）
  'ach_stealth_1',
  'ach_stealth_2',
  'ach_stealth_3',
  // V0.8 世界体系成就（仅末尾追加，保持历史位图 100% 兼容）
  'ach_artifact_lv_25',
  'ach_artifact_lv_100',
  'ach_inscriptions_6',
  'ach_encounter_10',
  'ach_cave_vein_20',
  'ach_vow_1',
  'ach_vow_6',
  // V1.0 开宗立派成就（仅末尾追加，总计 88 项，保持历史位图 100% 兼容）
  'ach_sect_founded',
  'ach_sect_laws_3',
  'ach_sect_laws_all',
];

export function getPlayerSkin(skinId?: PlayerSkinId | null): PlayerSkinDef {
  if (skinId && PLAYER_SKINS[skinId]) return PLAYER_SKINS[skinId];
  return PLAYER_SKINS.default;
}

/** 获取当前存档可见的法相皮肤列表（隐藏限定皮肤未解锁时不展示、不计入分母） */
export function getVisibleSkinOrder(save: SaveData): PlayerSkinId[] {
  const unlocked = new Set<PlayerSkinId>(save.unlockedSkins ?? ['default']);
  unlocked.add('default');
  return PLAYER_SKIN_ORDER.filter((id) => {
    const def = PLAYER_SKINS[id];
    if (!def) return false;
    return !def.hidden || unlocked.has(id);
  });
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
  const visibleSkins = getVisibleSkinOrder(save);
  const achCount = (save.achievements ?? []).length;
  // 初始青衫剑修不计额外，每多解锁 1 套成就/限定皮肤 +3%，额外每 4 个成就 +1.5% 攻血收藏感
  const extraSkins = Math.max(0, unlockedCount - 1);
  const dmgHpMult = 1 + extraSkins * 0.03 + Math.floor(achCount / 4) * 0.015;
  return {
    unlockedCount,
    totalSkins: visibleSkins.length,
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
    if (achSet.has(ach.id) && (!ach.rewardSkinId || skinSet.has(ach.rewardSkinId))) {
      continue;
    }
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
