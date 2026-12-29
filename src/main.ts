import './styles.css';
import { GameEngine } from './game/engine';
import { AppView } from './ui/appView';
import { BossKeyView } from './ui/bossKeyView';
import { hideGameTooltip, initGameTooltip } from './ui/tooltip';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('缺少 #app 挂载节点');
}

initGameTooltip();

const engine = new GameEngine();

const bossKeyView = new BossKeyView(engine, () => {
  setBossKey(false);
});

function setBossKey(active: boolean): void {
  if (active) {
    hideGameTooltip();
  }
  bossKeyView.setActive(active);
  appView.setDisguised(active);
  engine.setDisguised(active);
}

const appView = new AppView(appRoot, engine, () => {
  setBossKey(!bossKeyView.isActive());
});

engine.subscribe(() => {
  appView.syncAll(false);
});

// 仅保留 Esc 老板键，神通全部自动施放或鼠标点击
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    ev.preventDefault();
    setBossKey(!bossKeyView.isActive());
  }
});

engine.start();

// 仅在生产构建注册离线 PWA Service Worker，绝不干扰 vite dev 热更新
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    try {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // 离线缓存注册失败不影响游戏正常运行
      });
    } catch {
      // 忽略受限环境下的 Service Worker 注册异常
    }
  });
}
