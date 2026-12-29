import type { ActiveSkillId } from '../game/types';

export interface SkillVisualMeta {
  accent: string;
  svg: string;
}

const SKILL_VISUAL_META: Record<ActiveSkillId, SkillVisualMeta> = {
  // 1. 青莲剑诀 — celadon flying sword slash
  sword_slash: {
    accent: '#5ee2c0',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M5 17.5C8.2 19.5 13.8 18.8 18.2 14.4" stroke="currentColor" stroke-opacity="0.42" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M19.5 4.5L15.2 5.4L9.2 11.4L12.6 14.8L18.6 8.8L19.5 4.5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M17.2 6.8L11 13" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M7.6 10.6L13.4 16.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M9.4 14.6L5.5 18.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
      <circle cx="5" cy="19" r="1.2" fill="currentColor"/>
    </svg>`,
  },

  // 2. 九霄引雷 — electric violet/gold heavenly lightning bolt
  sky_thunder: {
    accent: '#c49bff',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M13.6 3L6.2 13.2H11.6L10.4 21L17.8 10.8H12.4L13.6 3Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>
      <path d="M4.5 7.5L6.5 8.5M19.5 15.5L17.5 14.5" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="18.2" cy="6.2" r="1.1" fill="currentColor" fill-opacity="0.72"/>
    </svg>`,
  },

  // 3. 太虚吐纳 — jade sacred 8-petal lotus
  lotus_guard: {
    accent: '#5be0a8',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M12 4.2C14.1 7.1 14.6 10.2 12 13.2C9.4 10.2 9.9 7.1 12 4.2Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M7.2 7.4C10.1 8.5 11.4 10.8 11.2 14C8.2 13.5 6.6 10.8 7.2 7.4Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M16.8 7.4C13.9 8.5 12.6 10.8 12.8 14C15.8 13.5 17.4 10.8 16.8 7.4Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M3.8 12.6C6.9 12.2 9.5 13.4 11 16.2C7.8 16.8 5 15.4 3.8 12.6Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M20.2 12.6C17.1 12.2 14.5 13.4 13 16.2C16.2 16.8 19 15.4 20.2 12.6Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M6.5 18.8H17.5" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="12" cy="14.5" r="1.4" fill="currentColor"/>
    </svg>`,
  },

  // 4. 红莲业火 — crimson lotus flame
  flame_ring: {
    accent: '#ff6f4c',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <circle cx="12" cy="13.2" r="7.6" stroke="currentColor" stroke-opacity="0.35" stroke-width="1.35" stroke-dasharray="3.2 2.4"/>
      <path d="M12.2 3.6C14.8 6.8 17.4 9.5 17.4 13.4C17.4 16.6 15 19.2 12 19.2C9 19.2 6.6 16.7 6.6 13.5C6.6 11.1 7.9 9.2 9.2 7.8C9.2 9.5 10.1 10.5 10.9 10.8C10.5 8.2 11.1 5.6 12.2 3.6Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
      <path d="M12 11.4C13.4 13.1 14 14.5 13.8 15.9C13.6 17.1 12.8 17.8 12 17.8C11.1 17.8 10.2 17 10.2 15.7C10.2 14.3 11 12.8 12 11.4Z" fill="currentColor" fill-opacity="0.65"/>
    </svg>`,
  },

  // 5. 万剑归宗 — cyan-gold multi-sword fan array
  myriad_swords: {
    accent: '#72e3ff',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M12 3.2L13.5 6.4V15.4H10.5V6.4L12 3.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/>
      <path d="M12 15.4V20.5M9.2 15.4H14.8" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/>
      <path d="M6.4 5.5L8.6 13.8M17.6 5.5L15.4 13.8" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/>
      <path d="M3.2 9.4L7.2 15.2M20.8 9.4L16.8 15.2" stroke="currentColor" stroke-opacity="0.68" stroke-width="1.45" stroke-linecap="round"/>
      <path d="M5.2 18.6C7.6 17.3 16.4 17.3 18.8 18.6" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.35" stroke-linecap="round"/>
    </svg>`,
  },

  // 6. 嗜血魔剑 — crimson demonic crescent blade
  blood_blade: {
    accent: '#f24b6b',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M18.4 4.2C14.2 4.6 9.8 7.5 7.4 12.2C6.4 14.1 5.9 16 5.8 17.8C8.3 16.5 11.4 14.2 14.1 11.3C16.2 9.1 17.7 6.5 18.4 4.2Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M7.6 16.2L4.6 19.4M5.4 14.6L9.4 18.6" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>
      <path d="M16.5 13.5C17.8 15.2 18.4 16.4 18.4 17.5C18.4 18.7 17.5 19.6 16.5 19.6C15.5 19.6 14.6 18.7 14.6 17.5C14.6 16.4 15.2 15.2 16.5 13.5Z" fill="currentColor" fill-opacity="0.55" stroke="currentColor" stroke-width="1.2"/>
    </svg>`,
  },

  // 7. 玄冰镇狱 — glacial hexagonal ice crystal seal
  frost_bind: {
    accent: '#70d4ff',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <polygon points="12,5.6 17.5,8.8 17.5,15.2 12,18.4 6.5,15.2 6.5,8.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.3"/>
      <path d="M12 2.8V21.2M4 7.4L20 16.6M20 7.4L4 16.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M10.2 4.5L12 6.2L13.8 4.5M10.2 19.5L12 17.8L13.8 19.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="12" cy="12" r="2" fill="currentColor"/>
    </svg>`,
  },

  // 8. 太虚星陨 — astral falling star / constellation burst
  star_fall: {
    accent: '#f6cf6e',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M19.8 4.2L13.8 10.2M15.4 3.8L11.4 7.8M20.2 8.6L16.2 12.6" stroke="currentColor" stroke-opacity="0.5" stroke-width="1.45" stroke-linecap="round"/>
      <path d="M10.2 8.6L11.8 12.6L15.8 14.2L11.8 15.8L10.2 19.8L8.6 15.8L4.6 14.2L8.6 12.6L10.2 8.6Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
      <circle cx="5.2" cy="7.2" r="1.15" fill="currentColor" fill-opacity="0.78"/>
      <circle cx="18.2" cy="18" r="1.15" fill="currentColor" fill-opacity="0.6"/>
    </svg>`,
  },

  // 9. 裂空斩仙剑 — indigo-violet dimensional rift slash
  void_cleave: {
    accent: '#a78bfa',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M4.2 18.8C7.6 13.4 13.4 7.6 19.8 4.2C16.4 10.6 10.6 16.4 4.2 18.8Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M5.4 6.4L9.2 10.2M14.8 13.8L18.6 17.6" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M12 4.5L12.8 6.8L15 7.5M12 19.5L11.2 17.2L9 16.5" stroke="currentColor" stroke-opacity="0.7" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="12" cy="12" r="1.45" fill="currentColor"/>
    </svg>`,
  },

  // 10. 九幽冥火阵 — ghostly emerald-crimson nether wisp
  nether_flames: {
    accent: '#45e3b0',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M12 3.8C14.8 6.4 16.6 9.1 16.6 12.2C16.6 15.2 14.5 17.6 12 17.6C9.5 17.6 7.4 15.2 7.4 12.2C7.4 9.1 9.2 6.4 12 3.8Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
      <circle cx="12" cy="12.2" r="2.2" fill="currentColor" fill-opacity="0.78"/>
      <path d="M5.2 16.8C6.9 19.2 9.3 20.4 12 20.4C14.7 20.4 17.1 19.2 18.8 16.8" stroke="currentColor" stroke-opacity="0.62" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="5.2" cy="9.4" r="1.15" fill="currentColor" fill-opacity="0.65"/>
      <circle cx="18.8" cy="9.4" r="1.15" fill="currentColor" fill-opacity="0.65"/>
    </svg>`,
  },

  // 11. 太清护道剑阵 — imperial gold daoist bell / aegis shield
  dao_aegis: {
    accent: '#f2c464',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M12 3.4L18.8 6.2V11.8C18.8 16.1 15.9 19.2 12 20.8C8.1 19.2 5.2 16.1 5.2 11.8V6.2L12 3.4Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M12 6.8V16.8M8.6 11.2H15.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="12" cy="11.2" r="2.6" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.25"/>
    </svg>`,
  },

  // 12. 天劫紫霄神雷 — violet-gold triple tribulation thunder
  heaven_tribulation: {
    accent: '#d48cff',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M5.2 7.2C6.4 5.2 9 4.2 12 4.2C15 4.2 17.6 5.2 18.8 7.2" stroke="currentColor" stroke-opacity="0.6" stroke-width="1.55" stroke-linecap="round"/>
      <path d="M12.8 6.2L9.6 12.8H12.5L11.2 20.5L15.4 11.8H12.4L12.8 6.2Z" fill="currentColor" fill-opacity="0.32" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M7.2 8.2L4.6 13H6.8L5.6 17.4" stroke="currentColor" stroke-opacity="0.72" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M17.2 8.2L15.2 12.6H17.4L16.2 17.4" stroke="currentColor" stroke-opacity="0.72" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },

  // 13. 万兽共鸣天啸 — amber-jade beast fang / totem roar
  beast_roar: {
    accent: '#f59e42',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <path d="M5.4 8.2L7.2 4.4L10.4 7.2H13.6L16.8 4.4L18.6 8.2L17.4 15.6L12 19.6L6.6 15.6L5.4 8.2Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
      <path d="M8.8 11.2L10.4 10.4M15.2 11.2L13.6 10.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M9.2 14.4L10.4 16.6L12 14.8L13.6 16.6L14.8 14.4" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M3 10.8C2.4 12.4 2.6 14 3.4 15.4M21 10.8C21.6 12.4 21.4 14 20.6 15.4" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.35" stroke-linecap="round"/>
    </svg>`,
  },

  // 14. 鸿蒙开天一剑 — radiant gold-cyan primordial taiji cleave
  primordial_slash: {
    accent: '#ffd978',
    svg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" focusable="false">
      <circle cx="12" cy="12" r="7.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.62" stroke-width="1.45"/>
      <path d="M12 4.6C14.6 4.6 16 6.5 16 8.4C16 10.4 14.2 12 12 12C9.8 12 8 13.6 8 15.6C8 17.5 9.4 19.4 12 19.4" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M4.2 19.8L19.8 4.2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M15.4 4.4L19.8 4.2L19.6 8.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="10.2" cy="8.2" r="1.15" fill="currentColor"/>
      <circle cx="13.8" cy="15.8" r="1.15" fill="currentColor" fill-opacity="0.75"/>
    </svg>`,
  },
};

export function getSkillVisualMeta(id: ActiveSkillId): SkillVisualMeta {
  return SKILL_VISUAL_META[id];
}
