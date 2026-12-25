const GAME_TITLE = '摸鱼问道 · Slack to Immortality';
const BOSS_TITLE = 'Q4 研发交付进度周报 - 在线协同表格';

const GAME_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23132026'/%3E%3Ccircle cx='32' cy='32' r='22' fill='none' stroke='%234eb89d' stroke-width='3'/%3E%3Cpath d='M32 14 L38 36 L32 48 L26 36 Z' fill='%23d9a959'/%3E%3Ccircle cx='32' cy='28' r='3' fill='%23132026'/%3E%3C/svg%3E";

const BOSS_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%231f883d'/%3E%3Crect x='14' y='16' width='36' height='32' rx='3' fill='none' stroke='%23ffffff' stroke-width='4'/%3E%3Cline x1='14' y1='27' x2='50' y2='27' stroke='%23ffffff' stroke-width='3'/%3E%3Cline x1='28' y1='16' x2='28' y2='48' stroke='%23ffffff' stroke-width='3'/%3E%3C/svg%3E";

interface FakeRow {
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

const FAKE_ROWS: FakeRow[] = [
  {
    code: 'OPS-412',
    name: '核心订单对账链路异步化重构',
    group: 'core',
    owner: '林哲远',
    progress: 86,
    status: '联调中',
    statusTone: 'blue',
    milestone: '12-26 灰度发布',
    updated: '刚刚',
  },
  {
    code: 'OPS-419',
    name: '华东机房缓存命中率与冷启动优化',
    group: 'perf',
    owner: '陈思琪',
    progress: 72,
    status: '压测验证',
    statusTone: 'amber',
    milestone: '12-28 全量切换',
    updated: '6 分钟前',
  },
  {
    code: 'OPS-425',
    name: '商家后台多维指标导出权限收敛',
    group: 'core',
    owner: '周明轩',
    progress: 100,
    status: '已上线',
    statusTone: 'green',
    milestone: '已完成验收',
    updated: '22 分钟前',
  },
  {
    code: 'OPS-431',
    name: '消息推送通道弱网重连退避策略',
    group: 'perf',
    owner: '许嘉宁',
    progress: 64,
    status: '正常推进',
    statusTone: 'blue',
    milestone: '12-29 提测',
    updated: '41 分钟前',
  },
  {
    code: 'OPS-438',
    name: 'Q4 财务结算报表字段口径对齐',
    group: 'core',
    owner: '顾晓岚',
    progress: 92,
    status: '待验收',
    statusTone: 'amber',
    milestone: '12-25 评审',
    updated: '1 小时前',
  },
  {
    code: 'OPS-396',
    name: '历史工单归档与冷热表分离脚本',
    group: 'done',
    owner: '张宇航',
    progress: 100,
    status: '已归档',
    statusTone: 'gray',
    milestone: '12-18 结项',
    updated: '昨天 18:10',
  },
  {
    code: 'OPS-442',
    name: '前端静态资源分包与首屏 LCP 治理',
    group: 'perf',
    owner: '苏清越',
    progress: 78,
    status: '正常推进',
    statusTone: 'blue',
    milestone: '12-30 合入主干',
    updated: '今天 14:35',
  },
];

export class BossKeyView {
  private root: HTMLDivElement;
  private filter: 'all' | 'core' | 'perf' | 'done' = 'all';
  private active = false;
  private onExit: () => void;

  constructor(onExit: () => void) {
    this.onExit = onExit;
    this.root = document.createElement('div');
    this.root.className = 'boss-screen hidden';
    this.root.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.root);
    this.render();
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
  }

  isActive(): boolean {
    return this.active;
  }

  private render(): void {
    const rows =
      this.filter === 'all'
        ? FAKE_ROWS
        : FAKE_ROWS.filter((r) => r.group === this.filter);

    const tabBtn = (id: 'all' | 'core' | 'perf' | 'done', label: string): string =>
      `<button class="boss-tab ${this.filter === id ? 'active' : ''}" data-filter="${id}">${label}</button>`;

    this.root.innerHTML = `
      <header class="boss-header">
        <div class="boss-brand">
          <span class="boss-logo">⊞</span>
          <span class="boss-breadcrumb">工作台 / 交付管理 / <strong>Q4 研发交付进度周报</strong></span>
        </div>
        <div class="boss-actions">
          <input class="boss-search" type="text" placeholder="筛选编号、项目名或负责人..." aria-label="筛选项目" />
          <button class="boss-btn" type="button" data-action="noop">导出 CSV</button>
          <button class="boss-btn boss-btn-primary" type="button" data-action="exit" title="按 Esc 键返回">刷新视图</button>
        </div>
      </header>

      <main class="boss-main">
        <section class="boss-kpis">
          <div class="boss-kpi">
            <span class="boss-kpi-label">本季度交付达成率</span>
            <strong class="boss-kpi-val">94.2%</strong>
            <span class="boss-kpi-sub up">较上周 +1.8%</span>
          </div>
          <div class="boss-kpi">
            <span class="boss-kpi-label">进行中迭代项</span>
            <strong class="boss-kpi-val">28</strong>
            <span class="boss-kpi-sub">其中高优 6 项</span>
          </div>
          <div class="boss-kpi">
            <span class="boss-kpi-label">线上 P0 / P1 故障</span>
            <strong class="boss-kpi-val">0</strong>
            <span class="boss-kpi-sub up">连续稳定运行 46 天</span>
          </div>
          <div class="boss-kpi">
            <span class="boss-kpi-label">平均需求交付周期</span>
            <strong class="boss-kpi-val">6.4 天</strong>
            <span class="boss-kpi-sub">目标 ≤ 7.0 天</span>
          </div>
        </section>

        <section class="boss-sheet">
          <div class="boss-sheet-bar">
            <div class="boss-tabs">
              ${tabBtn('all', '全部项目 (7)')}
              ${tabBtn('core', '核心链路')}
              ${tabBtn('perf', '性能专项')}
              ${tabBtn('done', '已归档')}
            </div>
            <span class="boss-sync">云端协同已同步 · 自动保存正常</span>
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
              <tbody>
                ${rows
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
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filter = btn.dataset.filter as 'all' | 'core' | 'perf' | 'done';
        this.render();
      });
    });

    this.root.querySelector('[data-action="exit"]')?.addEventListener('click', () => {
      this.onExit();
    });
  }
}
