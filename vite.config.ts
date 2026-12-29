import { defineConfig } from 'vite';

const GAME_WORLD_MODULES = [
  '/src/game/worldSystems.ts',
  '/src/game/builds.ts',
  '/src/game/bestiary.ts',
  '/src/game/talents.ts',
  '/src/game/achievements.ts',
];

const UI_MODAL_MODULES = [
  '/src/ui/caveModal.ts',
  '/src/ui/encounterModal.ts',
  '/src/ui/talentTreeModal.ts',
  '/src/ui/towerModal.ts',
  '/src/ui/bestiaryModal.ts',
  '/src/ui/achievementModal.ts',
  '/src/ui/floorJumpModal.ts',
  '/src/ui/bossKeyView.ts',
  '/src/ui/shareCard.ts',
];

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/break_eternity.js/')) {
            return 'vendor-bignum';
          }
          if (GAME_WORLD_MODULES.some((suffix) => normalized.endsWith(suffix))) {
            return 'game-world';
          }
          if (UI_MODAL_MODULES.some((suffix) => normalized.endsWith(suffix))) {
            return 'ui-modals';
          }
          return undefined;
        },
      },
    },
  },
});
