import { computeBestiarySummary } from '../game/bestiary';
import {
  getQiRequired,
  HERB_TRIALS,
  HUNT_TRIALS,
  SWORD_TRIALS,
  TOWER_STAGES,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import { decRatio } from '../game/mathSafe';
import { formatNum } from './format';

const GAME_TITLE = '摸鱼问道 · Slack to Immortality';
const BOSS_TITLE = 'Q4 研发交付进度周报 - 在线协同表格';

const GAME_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23132026'/%3E%3Ccircle cx='32' cy='32' r='22' fill='none' stroke='%234eb89d' stroke-width='3'/%3E%3Cpath d='M32 14 L38 36 L32 48 L26 36 Z' fill='%23d9a959'/%3E%3Ccircle cx='32' cy='28' r='3' fill='%23132026'/%3E%3C/svg%3E";

const BOSS_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%231f883d'/%3E%3Crect x='14' y='16' width='36' height='32' rx='3' fill='none' stroke='%23ffffff' stroke-width='4'/%3E%3Cline x1='14' y1='27' x2='50' y2='27' stroke='%23ffffff' stroke-width='3'/%3E%3Cline x1='28' y1='16' x2='28' y2='48' stroke='%23ffffff' stroke-width='3'/%3E%3C/svg%3E";

const CLUSTER_REGIONS = [
  'CN-East',
  'CN-North',
  'CN-South',
  'AP-SG',
  'AP-TYO',
  'EU-FRA',
  'US-West',
  'US-East',
] as const;

type FilterTab = 'all' | 'core' | 'perf' | 'done';

interface TelemetryRow {
  code: string;
  name: string;
  group: 'core' | 'perf' | 'done';
  owner: string;
  progress: number;
  status: string;
  statusTone: 'green' | 'blue' | 'amber' | 'gray';
  milestone: string;
  updated: string;
}

interface StealthEngineExt {
  attemptBreakthrough?: () => boolean;
  recordStealthAction?: () => void;
}

function getClusterCode(floor: number): string {
  const idx = Math.floor((Math.max(1, floor) - 1) / 10);
  const region = CLUSTER_REGIONS[idx % CLUSTER_REGIONS.length];
  const zone = (idx % 4) + 1;
  return `${region}-Z${zone}`;
}

function getStageCode(playerLevel: number): string {
  const lv = Math.max(1, Math.floor(playerLevel));
  const major = Math.floor(lv / 100) + 1;
  const minor = String(lv % 100).padStart(2, '0');
  return `V${major}.${minor}`;
}

function formatClockNow(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export class BossKeyView {
  private engine: GameEngine;
  private root: HTMLDivElement;
  private filter: FilterTab = 'all';
  private searchQuery = '';
  private active = false;
  private refreshTimer: number | null = null;
  private onExit: () => void;

  private searchInput!: HTMLInputElement;
  private stealthBreakBtn!: HTMLButtonElement;
  private stealthEquipBtn!: HTMLButtonElement;
  private kpisEl!: HTMLElement;
  private tabsEl!: HTMLElement;
  private syncEl!: HTMLElement;
  private tbodyEl!: HTMLTableSectionElement;

  constructor(engine: GameEngine, onExit: () => void) {
    this.engine = engine;
    this.onExit = onExit;
    this.root = document.createElement('div');
    this.root.className = 'boss-screen hidden';
    this.root.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.root);
    this.buildShell();
    this.refresh();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.root.classList.toggle('hidden', !active);
    this.root.setAttribute('aria-hidden', active ? 'false' : 'true');
    document.title = active ? BOSS_TITLE : GAME_TITLE;
    const icon = document.getElementById('dynamic-favicon') as HTMLLinkElement | null;
    if (icon) {
      icon.href = active ? BOSS_FAVICON : GAME_FAVICON;
    }

    if (this.refreshTimer !== null) {
      window.clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }

    if (active) {
      this.refresh();
      this.refreshTimer = window.setInterval(() => {
        if (this.active) {
          this.refresh();
        }
      }, 1200);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <header class="boss-header">
        <div class="boss-brand">
          <span class="boss-logo">⊞</span>
          <span class="boss-breadcrumb">工作台 / 交付管理 / <strong>Q4 研发交付进度周报</strong></span>
        </div>
        <div class="boss-actions">
          <input class="boss-search" type="text" placeholder="筛选编号、事项名或负责人..." aria-label="筛选事项" />
          <button class="boss-btn" type="button" data-action="stealth-break" disabled>暂无待审 MR</button>
          <button class="boss-btn" type="button" data-action="stealth-equip" disabled>同步资产 (0)</button>
          <button class="boss-btn boss-btn-primary" type="button" data-action="exit" title="按 Esc 键返回">刷新视图</button>
        </div>
      </header>

      <main class="boss-main">
        <section class="boss-kpis" data-ref="boss-kpis"></section>

        <section class="boss-sheet">
          <div class="boss-sheet-bar">
            <div class="boss-tabs" data-ref="boss-tabs"></div>
            <span class="boss-sync" data-ref="boss-sync">云端协同已同步 · 自动保存正常</span>
          </div>

          <div class="boss-table-wrap">
            <table class="boss-table">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>事项名称</th>
                  <th>负责人</th>
                  <th>进度</th>
                  <th>当前状态</th>
                  <th>下一里程碑</th>
                  <th>最近更新</th>
                </tr>
              </thead>
              <tbody data-ref="boss-tbody"></tbody>
            </table>
          </div>
        </section>
      </main>
    `;

    this.searchInput = this.root.querySelector<HTMLInputElement>('.boss-search')!;
    this.stealthBreakBtn = this.root.querySelector<HTMLButtonElement>('[data-action="stealth-break"]')!;
    this.stealthEquipBtn = this.root.querySelector<HTMLButtonElement>('[data-action="stealth-equip"]')!;
    this.kpisEl = this.root.querySelector<HTMLElement>('[data-ref="boss-kpis"]')!;
    this.tabsEl = this.root.querySelector<HTMLElement>('[data-ref="boss-tabs"]')!;
    this.syncEl = this.root.querySelector<HTMLElement>('[data-ref="boss-sync"]')!;
    this.tbodyEl = this.root.querySelector<HTMLTableSectionElement>('[data-ref="boss-tbody"]')!;

    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput.value;
      this.renderTableOnly();
    });

    this.tabsEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-filter]');
      if (!btn) return;
      const nextFilter = btn.dataset.filter as FilterTab | undefined;
      if (!nextFilter || nextFilter === this.filter) return;
      this.filter = nextFilter;
      this.renderTabsAndTable();
    });

    this.stealthBreakBtn.addEventListener('click', () => {
      if (!this.engine.canBreakthrough()) return;
      const ext = this.engine as unknown as StealthEngineExt;
      if (typeof ext.attemptBreakthrough === 'function') {
        ext.attemptBreakthrough();
      } else {
        this.engine.breakthrough();
      }
      ext.recordStealthAction?.();
      this.refresh();
    });

    this.stealthEquipBtn.addEventListener('click', () => {
      if (this.engine.getNavigationBadges().bagUpgrades <= 0) return;
      const ext = this.engine as unknown as StealthEngineExt;
      this.engine.equipBestAll();
      ext.recordStealthAction?.();
      this.refresh();
    });

    this.root.querySelector('[data-action="exit"]')?.addEventListener('click', () => {
      this.onExit();
    });
  }

  private buildRows(): {
    rows: TelemetryRow[];
    qiPct: number;
    canBreak: boolean;
    bagUpgrades: number;
    realmShort: string;
    stealthMin: number;
    stealthSec: number;
  } {
    const { save, runtime, stats } = this.engine;
    const badges = this.engine.getNavigationBadges();
    const canBreak = this.engine.canBreakthrough();
    const qiReq = getQiRequired(save.playerLevel, save.tribulationStage);
    const qiPct = Math.max(0, Math.min(100, decRatio(save.qi, qiReq, 0) * 100));
    const realmShort = getStageCode(save.playerLevel);
    const realmCode = getClusterCode(save.floor);

    const totalStealthSec = Math.max(0, Math.floor(save.stealthSeconds ?? 0));
    const stealthMin = Math.floor(totalStealthSec / 60);
    const stealthSec = totalStealthSec % 60;

    // 1. 当前波次 / 压测进度
    const bossEnemy = runtime.enemies.find((e) => e.isBoss);
    const inBoss = save.wave >= 5 || Boolean(bossEnemy);
    let sprintProgress = Math.min(100, Math.max(0, save.wave * 20));
    if (bossEnemy && bossEnemy.maxHp.gt(0)) {
      const hpLeftRatio = Math.max(0, Math.min(1, decRatio(bossEnemy.hp, bossEnemy.maxHp, 1)));
      sprintProgress = Math.min(100, Math.max(0, Math.round((1 - hpLeftRatio) * 100)));
    }

    // 4. 星轨拓扑扩容进度
    const allocatedStars = (save.talentNodes?.length ?? 0) + (save.chaosInfusion ?? 0);
    const starProgress = Math.min(100, Math.round(allocatedStars / 10.05));

    // 5. 四大专项压测通过率
    const totalTrials =
      TOWER_STAGES.length + HERB_TRIALS.length + SWORD_TRIALS.length + HUNT_TRIALS.length;
    const clearedTrials =
      Math.min(TOWER_STAGES.length, save.towerCleared ?? 0) +
      Math.min(HERB_TRIALS.length, save.herbCleared ?? 0) +
      Math.min(SWORD_TRIALS.length, save.swordCleared ?? 0) +
      Math.min(HUNT_TRIALS.length, save.huntCleared ?? 0);
    const trialProgress = Math.min(100, Math.round((clearedTrials / Math.max(1, totalTrials)) * 100));

    // 6. 外勤巡检与内部工单流转（零仙侠词汇，100% 运维台账口径）
    const nowMs = Date.now();
    const expeditions = save.cave?.expeditions ?? [];
    let expRunning = 0;
    let expReady = 0;
    let expRatioSum = 0;
    for (const exp of expeditions) {
      const elapsedSec = Math.max(0, (nowMs - exp.startedAt) / 1000);
      const dur = Math.max(1, exp.durationSec);
      if (elapsedSec >= dur) {
        expReady += 1;
        expRatioSum += 1;
      } else {
        expRunning += 1;
        expRatioSum += Math.min(0.99, elapsedSec / dur);
      }
    }
    const maxExpSlots = Math.max(1, stats.maxExpeditionSlots ?? 1);
    const pendingTickets = Math.max(0, Math.floor(save.encounterSlips ?? 0));
    const maxTickets = Math.max(1, stats.maxEncounterSlips ?? 3);
    const fieldOpsProgress =
      expReady > 0
        ? 100
        : expeditions.length > 0
          ? Math.min(99, Math.max(4, Math.round((expRatioSum / expeditions.length) * 100)))
          : Math.min(100, Math.round((pendingTickets / maxTickets) * 100));

    // 7. 样本知识库归档率
    const bestiary = computeBestiarySummary(save);
    const archiveProgress = Math.min(
      100,
      Math.round((bestiary.unlockedCount / Math.max(1, bestiary.totalUnique)) * 100)
    );

    // 8. 后台守护进程 SLA 巡航
    const stealthActions = save.stealthActions ?? 0;
    const sectFounded = Boolean(save.sect?.founded);
    const sectLawsCount = Array.isArray(save.sect?.laws) ? save.sect.laws.length : 0;
    const orgTelemetryNote = sectFounded
      ? `组织效能：已建制 5 席 · ${sectLawsCount}/6 自动化脚本上线`
      : '';
    const slaProgress =
      totalStealthSec >= 3600
        ? 100
        : Math.min(99, Math.max(1, Math.round((totalStealthSec / 3600) * 100)));

    const bagCapacity = Math.max(1, save.bagCapacity);
    const bagProgress = Math.min(100, Math.round((save.bag.length / bagCapacity) * 100));

    const rows: TelemetryRow[] = [
      {
        code: `OPS-${save.floor}`,
        name: `核心服务压测 · ${realmCode} 节点灰度`,
        group: 'core',
        owner: '林哲远',
        progress: sprintProgress,
        status: inBoss ? '高压压测' : '联调中',
        statusTone: inBoss ? 'amber' : 'blue',
        milestone: `Sprint #${save.floor + 1} 灰度切换`,
        updated: '实时',
      },
      {
        code: `BUILD-${save.playerLevel}`,
        name: '主干构建流水线与自动化发布验证',
        group: 'core',
        owner: '周明轩',
        progress: Math.round(qiPct),
        status: canBreak ? '待审批合入' : '编译中',
        statusTone: canBreak ? 'green' : 'blue',
        milestone: `阶段 ${realmShort} 封版`,
        updated: canBreak ? '刚刚' : '持续集成中',
      },
      {
        code: `ASSET-${save.bag.length}`,
        name: `仓储资产池整理与自动归档任务 (${save.bag.length}/${save.bagCapacity})`,
        group: 'core',
        owner: '顾晓岚',
        progress: bagProgress,
        status: badges.bagUpgrades > 0 ? '有可更新项' : '已对齐',
        statusTone: badges.bagUpgrades > 0 ? 'amber' : 'green',
        milestone: badges.bagUpgrades > 0 ? `待同步 ${badges.bagUpgrades} 项` : '容量健康',
        updated: '刚刚',
      },
      {
        code: 'METRIC-901',
        name: 'Q4 算力配额与星轨拓扑扩容规划',
        group: 'perf',
        owner: '陈思琪',
        progress: starProgress,
        status: badges.ascensionReady ? '可立项升级' : '正常推进',
        statusTone: badges.ascensionReady ? 'green' : 'blue',
        milestone: badges.ascensionReady
          ? `可申请配额 +${badges.ascensionPoints}`
          : `已部署 ${allocatedStars} 节点`,
        updated: '3 分钟前',
      },
      {
        code: 'QA-404',
        name: '四大专项稳定性压测与回归用例巡检',
        group: 'perf',
        owner: '许嘉宁',
        progress: trialProgress,
        status:
          clearedTrials >= totalTrials
            ? '全量通过'
            : badges.trialsReady
              ? '待回归验证'
              : '持续巡检',
        statusTone:
          clearedTrials >= totalTrials ? 'green' : badges.trialsReady ? 'amber' : 'blue',
        milestone: `已通过 ${clearedTrials}/${totalTrials} 项`,
        updated: '12 分钟前',
      },
      {
        code: 'OPS-204',
        name: `外勤巡检调度与内部工单流转 (${expeditions.length}/${maxExpSlots} 通道)`,
        group: 'perf',
        owner: '陆景深',
        progress: fieldOpsProgress,
        status:
          expReady > 0
            ? '待签收验收'
            : pendingTickets > 0
              ? '有待办工单'
              : expRunning > 0
                ? '巡检执行中'
                : '队列空闲',
        statusTone:
          expReady > 0 ? 'green' : pendingTickets > 0 ? 'amber' : expRunning > 0 ? 'blue' : 'gray',
        milestone: `外勤巡检任务: ${expRunning} 进行中 / ${expReady} 待签收 · 待处理内部工单: ${pendingTickets}`,
        updated: expReady > 0 || pendingTickets > 0 ? '刚刚' : '5 分钟前',
      },
      {
        code: 'DOC-318',
        name: '历史异常样本知识库与归档索引维护',
        group: 'done',
        owner: '张宇航',
        progress: archiveProgress,
        status: bestiary.unlockedCount >= bestiary.totalUnique ? '已归档' : '同步归档',
        statusTone: bestiary.unlockedCount >= bestiary.totalUnique ? 'gray' : 'green',
        milestone: `已收录 ${bestiary.unlockedCount}/${bestiary.totalUnique} 条`,
        updated: '25 分钟前',
      },
      {
        code: 'SLA-999',
        name: '后台静默守护进程 SLA 可用性与专注巡航',
        group: 'done',
        owner: '苏清越',
        progress: slaProgress,
        status: '稳定运行',
        statusTone: 'green',
        milestone: orgTelemetryNote
          ? stealthActions > 0
            ? `${orgTelemetryNote} · 静默变更 ${stealthActions} 次`
            : orgTelemetryNote
          : stealthActions > 0
            ? `静默变更 ${stealthActions} 次 · 算力 ${formatNum(stats.combatPower)}`
            : '零告警运行中',
        updated: '实时',
      },
    ];

    return {
      rows,
      qiPct,
      canBreak,
      bagUpgrades: badges.bagUpgrades,
      realmShort,
      stealthMin,
      stealthSec,
    };
  }

  private renderTabsAndTable(rows?: TelemetryRow[]): void {
    const allRows = rows ?? this.buildRows().rows;
    const coreCount = allRows.filter((r) => r.group === 'core').length;
    const perfCount = allRows.filter((r) => r.group === 'perf').length;
    const doneCount = allRows.filter((r) => r.group === 'done').length;

    const tabBtn = (id: FilterTab, label: string): string =>
      `<button class="boss-tab ${this.filter === id ? 'active' : ''}" type="button" data-filter="${id}">${label}</button>`;

    this.tabsEl.innerHTML = [
      tabBtn('all', `全部项目 (${allRows.length})`),
      tabBtn('core', `核心链路 (${coreCount})`),
      tabBtn('perf', `性能专项 (${perfCount})`),
      tabBtn('done', `已归档 (${doneCount})`),
    ].join('');

    this.renderTableOnly(allRows);
  }

  private renderTableOnly(rows?: TelemetryRow[]): void {
    const allRows = rows ?? this.buildRows().rows;
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = allRows.filter((r) => {
      if (this.filter !== 'all' && r.group !== this.filter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.owner.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q) ||
        r.milestone.toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      this.tbodyEl.innerHTML = `
        <tr>
          <td colspan="7" class="muted-cell" style="text-align:center;padding:24px;">未找到匹配的交付事项</td>
        </tr>
      `;
      return;
    }

    this.tbodyEl.innerHTML = filtered
      .map(
        (r) => `
      <tr>
        <td class="mono">${r.code}</td>
        <td class="strong-cell">${r.name}</td>
        <td>${r.owner}</td>
        <td>
          <div class="boss-prog">
            <div class="boss-prog-track"><div class="boss-prog-fill" style="width:${r.progress}%"></div></div>
            <span class="mono">${r.progress}%</span>
          </div>
        </td>
        <td><span class="boss-pill tone-${r.statusTone}">${r.status}</span></td>
        <td>${r.milestone}</td>
        <td class="muted-cell">${r.updated}</td>
      </tr>
    `
      )
      .join('');
  }

  private refresh(): void {
    const { save, runtime, stats } = this.engine;
    const { rows, qiPct, canBreak, bagUpgrades, realmShort, stealthMin, stealthSec } =
      this.buildRows();

    // 顶部隐蔽操作按钮（100% 企业控制台风格）
    this.stealthBreakBtn.disabled = !canBreak;
    this.stealthBreakBtn.classList.toggle('boss-btn-stealth-ready', canBreak);
    this.stealthBreakBtn.textContent = canBreak ? '合入审批 (MR)' : '暂无待审 MR';

    this.stealthEquipBtn.disabled = bagUpgrades <= 0;
    this.stealthEquipBtn.classList.toggle('boss-btn-stealth-ready', bagUpgrades > 0);
    this.stealthEquipBtn.textContent = `同步资产 (${bagUpgrades})`;

    // 4 张实时 KPI 卡片
    const secStr = String(stealthSec).padStart(2, '0');
    const stealthPct =
      save.sect?.founded && save.sect.doctrine === 'slack_sect' ? 30 : 15;
    this.kpisEl.innerHTML = `
      <div class="boss-kpi">
        <span class="boss-kpi-label">当前冲刺阶段</span>
        <strong class="boss-kpi-val mono">Sprint #${save.floor}</strong>
        <span class="boss-kpi-sub ${save.floor >= save.maxFloor ? 'up' : ''}">历史最高 #${save.maxFloor} · 阶段 ${realmShort}</span>
      </div>
      <div class="boss-kpi">
        <span class="boss-kpi-label">集群实时吞吐</span>
        <strong class="boss-kpi-val mono">QPS ${formatNum(runtime.dpsSample)}</strong>
        <span class="boss-kpi-sub">基线算力 ${formatNum(stats.combatPower)}</span>
      </div>
      <div class="boss-kpi">
        <span class="boss-kpi-label">CI 构建达成率</span>
        <strong class="boss-kpi-val mono">${qiPct.toFixed(1)}%</strong>
        <span class="boss-kpi-sub ${canBreak ? 'up' : ''}">${canBreak ? '待审批 MR (1) · 可合入' : '自动编译推进中'}</span>
      </div>
      <div class="boss-kpi">
        <span class="boss-kpi-label">静心专注时长</span>
        <strong class="boss-kpi-val mono">${stealthMin}m ${secStr}s</strong>
        <span class="boss-kpi-sub up">专注效率加成 +${stealthPct}% · 稳定运行</span>
      </div>
    `;

    this.syncEl.textContent = `云端协同已同步 · ${formatClockNow()}`;
    this.renderTabsAndTable(rows);
  }
}
