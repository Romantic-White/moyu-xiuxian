import type { PlayerSkinId } from './types';

export interface RedeemCodeDef {
  /** 规范主键（统一去空格转大写存储到 redeemedCodes，同码别名共用一个主键防止重复领） */
  code: string;
  /** 可选别名（如同时支持中文名与拼音/英文输入） */
  aliases?: string[];
  /** 礼包标题（用于提示与日志） */
  title: string;
  /** 赠送灵石 */
  stones?: number;
  /** 赠送灵草 */
  herbs?: number;
  /** 赠送永久道果星图点数 */
  talentPoints?: number;
  /** 可选：解锁专属/隐藏限定道尊法相皮肤（在 achievements.ts 中设 hidden: true 即平时完全不显示） */
  skinId?: PlayerSkinId;
  /** 解锁限定皮肤时是否自动穿戴 */
  autoEquipSkin?: boolean;
}

/**
 * 本地离线兑换码配置表（每个存档限领一次）
 *
 * 后续给朋友加专属隐藏皮肤的方法：
 * 1. 在 src/game/types.ts 的 PlayerSkinId 中追加新皮肤 ID；
 * 2. 在 src/game/achievements.ts 的 PLAYER_SKIN_ORDER 和 PLAYER_SKINS 中新增配置并设 `hidden: true`；
 * 3. 在下方追加一条兑换码记录，填上 `skinId` 即可。
 */
export const REDEEM_CODE_LIST: RedeemCodeDef[] = [
  // 基础新手/日常礼包
  {
    code: 'MOYU666',
    title: '摸鱼见面礼',
    stones: 2000,
    herbs: 120,
    talentPoints: 5,
  },
  {
    code: 'WENDAO888',
    title: '问道启程礼',
    stones: 5000,
    herbs: 300,
    talentPoints: 10,
  },
  // 资源专项礼包
  {
    code: 'LINGSHI1E',
    title: '灵脉倾泻·一亿灵石',
    stones: 100_000_000,
  },
  {
    code: 'LINGCAO1E',
    title: '万药仙园·一亿灵草',
    herbs: 100_000_000,
  },
  {
    code: 'FEISHENG1W',
    title: '道果圆满·一万飞升点',
    talentPoints: 10_000,
  },
  // 挚友定制礼包
  {
    code: 'YANDARKCOLLAPSER',
    title: '挚友专属·暗星坍缩礼',
    talentPoints: 114_514,
  },
  // 挚友隐藏限定道尊法相皮肤（未兑换前在图鉴/法相中完全隐藏）
  {
    code: 'LINGLIN',
    aliases: ['灵麟'],
    title: '挚友限定法相·灵麟',
    skinId: 'friend_linglin',
    autoEquipSkin: true,
  },
  {
    code: 'QI777',
    title: '挚友限定法相·Qi777',
    skinId: 'friend_qi777',
    autoEquipSkin: true,
  },
  {
    code: 'YANDIANCAN',
    aliases: ['焰靛燦'],
    title: '挚友限定法相·焰靛燦',
    skinId: 'friend_yandiancan',
    autoEquipSkin: true,
  },
  {
    code: 'LAYU',
    aliases: ['柆雨'],
    title: '挚友限定法相·柆雨',
    skinId: 'friend_layu',
    autoEquipSkin: true,
  },
];

export function normalizeRedeemCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

const REDEEM_CODE_MAP = new Map<string, RedeemCodeDef>();
for (const entry of REDEEM_CODE_LIST) {
  REDEEM_CODE_MAP.set(normalizeRedeemCode(entry.code), entry);
  if (entry.aliases) {
    for (const alias of entry.aliases) {
      REDEEM_CODE_MAP.set(normalizeRedeemCode(alias), entry);
    }
  }
}

export function findRedeemCode(raw: string): RedeemCodeDef | null {
  const key = normalizeRedeemCode(raw);
  if (!key) return null;
  return REDEEM_CODE_MAP.get(key) ?? null;
}
