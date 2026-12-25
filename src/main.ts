import './styles.css';
import { GameEngine } from './game/engine';
import { AppView } from './ui/appView';
import { BossKeyView } from './ui/bossKeyView';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('缺少 #app 挂载节点');
}

const engine = new GameEngine();

const bossKeyView = new BossKeyView(() => {
  setBossKey(false);
});

function setBossKey(active: boolean): void {
  bossKeyView.setActive(active);
  engine.setDisguised(active);
  appView.setDisguised(active);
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
