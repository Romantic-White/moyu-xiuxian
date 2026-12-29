import { getActiveSoundSynth } from '../game/audio';
import type { GameEngine } from '../game/engine';
import { decMax, decSub, safeDec, ZERO, type Decimal } from '../game/mathSafe';
import { getTotalTalentPoints } from '../game/talents';
import type { TacticalElixirId, TempBuffState } from '../game/types';
import {
  CAVE_ARRAYS,
  ENCOUNTER_BY_ID,
  ENCOUNTER_INTERVAL_SEC,
  getMaxEncounterSlips,
  TACTICAL_ELIXIR_ORDER,
  TACTICAL_ELIXIRS,
} from '../game/worldSystems';
import { formatNum } from './format';

interface KarmaDisplayMeta {
  label: string;
  color: string;
  completed: boolean;
}

const KARMA_META: Record<string, KarmaDisplayMeta> = {
  saved_fox: { label: '救狐之恩', color: '#ff9ec7', completed: false },
  fox_repaid: { label: '狐仙报恩 · 圆满', color: '#ffb3d9', completed: true },
  drank_sword: { label: '酒剑之约', color: '#68f0cf', completed: false },
  sword_reunited: { label: '酒剑仙再会 · 圆满', color: '#5ef2c0', completed: true },
  tamed_blade: { label: '古剑涤煞', color: '#c988ff', completed: false },
  blade_oathed: { label: '古剑认主 · 圆满', color: '#d9a3ff', completed: true },
  helped_merchant: { label: '秘市之恩', color: '#f5c84c', completed: false },
  merchant_vip_done: { label: '秘市贵宾 · 圆满', color: '#ffe066', completed: true },
  helped_alchemist: { label: '续火之德', color: '#ff8a5b', completed: false },
  alchemist_legacy_done: { label: '丹圣遗炉 · 圆满', color: '#ff9e66', completed: true },
};

const CHOICE_NUMERALS = ['壹', '贰', '叁', '肆'] as const;

interface EncounterOutcomeView {
  encounterTitle: string;
  encounterTag: string;
  encounterColor: string;
  resultTitle: string;
  logText: string;
  essenceGained: Decimal;
  stonesGained: Decimal;
  herbsGained: Decimal;
  talentPtsGained: number;
  elixirsGained: Array<{ id: TacticalElixirId; count: number }>;
  buff: TempBuffState | null;
  setKarma: string | null;
  karmaBonusNote: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMmSs(totalSec: number): string {
  const sec = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getKarmaMeta(flag: string): KarmaDisplayMeta {
  return (
    KARMA_META[flag] ?? {
      label: flag,
      color: '#a8c4c2',
      completed: false,
    }
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function summarizeBuff(b: TempBuffState): string {
  const parts: string[] = [];
  if (b.dmgPct) parts.push(`全伤+${Math.round(b.dmgPct * 100)}%`);
  if (b.atkSpeedPct) parts.push(`攻速+${Math.round(b.atkSpeedPct * 100)}%`);
  if (b.critBonus) parts.push(`暴击+${Math.round(b.critBonus * 100)}%`);
  if (b.dmgReduceBonus) parts.push(`减伤+${Math.round(b.dmgReduceBonus * 100)}%`);
  if (b.qiMultAdd) parts.push(`修为+${Math.round(b.qiMultAdd * 100)}%`);
  if (b.herbMultAdd) parts.push(`灵草+${Math.round(b.herbMultAdd * 100)}%`);
  if (b.dropLuckAdd) parts.push(`气运+${Math.round(b.dropLuckAdd * 100)}%`);
  if (b.stoneMultAdd) parts.push(`灵石+${Math.round(b.stoneMultAdd * 100)}%`);
  if (b.tribulationRateBonus) parts.push(`渡劫+${Math.round(b.tribulationRateBonus * 100)}%`);
  return parts.join(' · ');
}

export class EncounterModal {
  private hostRef: HTMLElement | null = null;
  private engineRef: GameEngine | null = null;
  private onCloseRef: (() => void) | null = null;
  private outcome: EncounterOutcomeView | null = null;

  private lastMetaHtml = '';
  private lastKarmaHtml = '';
  private lastBodyHtml = '';
  private lastViewKey = '';

  private mountShell(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop" data-enc-backdrop>
        <div class="modal-card encounter-modal" role="dialog" aria-modal="true" aria-label="秘境奇遇玉简">
          <div class="modal-head-row enc-head-row">
            <div class="enc-title-wrap">
              <h2 class="serif">秘境奇遇玉简</h2>
              <div class="enc-meta-badges mono" data-enc-meta></div>
            </div>
            <button class="act-btn" type="button" data-enc-close>收卷</button>
          </div>

          <div class="enc-karma-strip hidden" data-enc-karma></div>

          <div class="enc-body" data-enc-body></div>
        </div>
      </div>
    `;

    this.outcome = null;
    this.lastMetaHtml = '';
    this.lastKarmaHtml = '';
    this.lastBodyHtml = '';
    this.lastViewKey = '';

    const backdrop = host.querySelector<HTMLElement>('[data-enc-backdrop]');
    backdrop?.addEventListener('click', (ev) => {
      const sound = getActiveSoundSynth() ?? this.engineRef?.sound ?? null;
      if (ev.target === backdrop) {
        sound?.playUiClick();
        this.onCloseRef?.();
        return;
      }

      const target = ev.target as HTMLElement;
      if (target.closest('[data-enc-close]')) {
        sound?.playUiClick();
        this.onCloseRef?.();
        return;
      }

      const engine = this.engineRef;
      const hostEl = this.hostRef;
      const onClose = this.onCloseRef;
      if (!engine || !hostEl || !onClose) return;

      const choiceBtn = target.closest<HTMLButtonElement>('[data-enc-choice]');
      if (choiceBtn && !choiceBtn.disabled) {
        const idx = Number(choiceBtn.dataset.encChoice);
        if (Number.isInteger(idx) && idx >= 0) {
          this.handleChooseOption(engine, idx, sound);
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const nextBtn = target.closest<HTMLButtonElement>('[data-enc-next]');
      if (nextBtn && !nextBtn.disabled) {
        this.outcome = null;
        this.lastViewKey = '';
        if (!engine.save.activeEncounterId && (engine.save.encounterSlips ?? 0) > 0) {
          engine.openNextEncounter();
        }
        sound?.playUiTab();
        this.render(hostEl, engine, onClose);
      }
    });
  }

  private handleChooseOption(
    engine: GameEngine,
    choiceIdx: number,
    sound: ReturnType<typeof getActiveSoundSynth>
  ): void {
    const save = engine.save;
    const activeId = save.activeEncounterId ?? null;
    if (!activeId) return;
    const enc = ENCOUNTER_BY_ID[activeId];
    if (!enc) return;
    const choice = enc.choices[choiceIdx];
    if (!choice) return;

    const spec = choice.resolve(save);
    const prevEssence = safeDec(save.artifactEssence, 0);
    const prevStones = safeDec(save.stones, 0);
    const prevHerbs = safeDec(save.herbs, 0);
    const prevTalentTotal = getTotalTalentPoints(save);
    const prevElixirs: Record<TacticalElixirId, number> = {
      tribulation_ward: save.cave?.elixirs.tribulation_ward ?? 0,
      berserk_fury: save.cave?.elixirs.berserk_fury ?? 0,
      fortune_seeker: save.cave?.elixirs.fortune_seeker ?? 0,
      dao_enlightenment: save.cave?.elixirs.dao_enlightenment ?? 0,
    };

    const res: unknown = engine.chooseEncounterOption(choiceIdx);

    const rejected =
      (res === false || res === null) && engine.save.activeEncounterId === activeId;
    if (rejected) {
      sound?.playUiClick();
      return;
    }

    sound?.playUiUpgrade();

    const essenceGained = decMax(ZERO, decSub(safeDec(save.artifactEssence, 0), prevEssence));
    const stonesGained = decMax(ZERO, decSub(safeDec(save.stones, 0), prevStones));
    const herbsGained = decMax(ZERO, decSub(safeDec(save.herbs, 0), prevHerbs));
    const talentDiff = Math.max(0, getTotalTalentPoints(save) - prevTalentTotal);
    const talentPtsGained = talentDiff > 0 ? talentDiff : spec.talentPts ?? 0;

    const elixirsGained: Array<{ id: TacticalElixirId; count: number }> = [];
    for (const eid of TACTICAL_ELIXIR_ORDER) {
      const diff = (save.cave?.elixirs[eid] ?? 0) - prevElixirs[eid];
      if (diff > 0) {
        elixirsGained.push({ id: eid, count: diff });
      }
    }
    if (elixirsGained.length === 0 && spec.elixir && spec.elixir.count > 0) {
      elixirsGained.push({ id: spec.elixir.id, count: spec.elixir.count });
    }

    const resTitle =
      isRecord(res) && typeof res.resultTitle === 'string' && res.resultTitle
        ? res.resultTitle
        : spec.resultTitle;
    const resLog =
      isRecord(res) && typeof res.logText === 'string' && res.logText
        ? res.logText
        : spec.logText;

    const liveBuff = spec.buff
      ? (save.tempBuffs?.find((b) => b.id === spec.buff?.id) ?? spec.buff)
      : null;

    this.outcome = {
      encounterTitle: enc.title,
      encounterTag: enc.tag,
      encounterColor: enc.color,
      resultTitle: resTitle,
      logText: resLog,
      essenceGained,
      stonesGained,
      herbsGained,
      talentPtsGained,
      elixirsGained,
      buff: liveBuff ? { ...liveBuff } : null,
      setKarma: spec.setKarma ?? null,
      karmaBonusNote: spec.karmaBonusNote ?? null,
    };
  }

  render(host: HTMLElement, engine: GameEngine, onClose: () => void): void {
    this.hostRef = host;
    this.engineRef = engine;
    this.onCloseRef = onClose;

    const isFreshMount = !host.querySelector('[data-enc-backdrop]');
    if (isFreshMount) {
      this.mountShell(host);
      if (!engine.save.activeEncounterId && (engine.save.encounterSlips ?? 0) > 0) {
        engine.openNextEncounter();
      }
    }

    const modalEl = host.querySelector<HTMLElement>('.encounter-modal');
    const bodyEl = host.querySelector<HTMLElement>('[data-enc-body]');
    const prevBodyScroll = bodyEl?.scrollTop ?? 0;
    const prevModalScroll = modalEl?.scrollTop ?? 0;

    const save = engine.save;
    const slips = save.encounterSlips ?? 0;
    const maxSlips = engine.stats.maxEncounterSlips ?? getMaxEncounterSlips(save);
    const totalEncounters = save.totalEncounters ?? 0;
    const karmaHistory = save.encounterHistory ?? [];

    const metaHtml = `
      <span class="enc-slip-badge ${slips > 0 ? 'has-slips' : ''}">余 ${slips}/${maxSlips} 枚</span>
      <span class="enc-count-badge">已历奇遇 ${totalEncounters} 次</span>
    `;

    const karmaHtml =
      karmaHistory.length > 0
        ? `
          <span class="enc-karma-label">因果印记</span>
          <div class="enc-karma-pills">
            ${karmaHistory
              .map((flag) => {
                const km = getKarmaMeta(flag);
                return `<span class="enc-karma-pill ${km.completed ? 'done' : ''}" style="--karma-color:${km.color}">${km.completed ? '✓ ' : '✦ '}${escapeHtml(km.label)}</span>`;
              })
              .join('')}
          </div>
        `
        : '';

    const activeId = save.activeEncounterId ?? null;
    const activeEnc = activeId ? ENCOUNTER_BY_ID[activeId] ?? null : null;

    const viewKey = this.outcome
      ? `outcome:${this.outcome.encounterTitle}:${this.outcome.resultTitle}`
      : activeEnc
        ? `story:${activeEnc.id}`
        : `empty:${slips > 0 ? 'has' : 'none'}`;
    const viewChanged = viewKey !== this.lastViewKey;
    this.lastViewKey = viewKey;

    let bodyHtml = '';
    if (this.outcome) {
      bodyHtml = this.renderOutcomeView(this.outcome, slips);
    } else if (activeEnc) {
      bodyHtml = this.renderStoryView(activeEnc);
    } else {
      bodyHtml = this.renderEmptyView(engine, slips, karmaHistory);
    }

    const metaEl = host.querySelector<HTMLElement>('[data-enc-meta]');
    if (metaEl && metaHtml !== this.lastMetaHtml) {
      this.lastMetaHtml = metaHtml;
      metaEl.innerHTML = metaHtml;
    }

    const karmaEl = host.querySelector<HTMLElement>('[data-enc-karma]');
    if (karmaEl && karmaHtml !== this.lastKarmaHtml) {
      this.lastKarmaHtml = karmaHtml;
      karmaEl.innerHTML = karmaHtml;
      karmaEl.classList.toggle('hidden', karmaHtml.length === 0);
    }

    if (bodyEl) {
      if (bodyHtml !== this.lastBodyHtml) {
        this.lastBodyHtml = bodyHtml;
        bodyEl.innerHTML = bodyHtml;
      }
      bodyEl.scrollTop = viewChanged ? 0 : prevBodyScroll;
    }
    if (modalEl) {
      modalEl.scrollTop = viewChanged ? 0 : prevModalScroll;
    }
  }

  private renderStoryView(enc: (typeof ENCOUNTER_BY_ID)[string]): string {
    const choicesHtml = enc.choices
      .map((choice, idx) => {
        const tone = choice.tone ?? 'jade';
        const numeral = CHOICE_NUMERALS[idx] ?? String(idx + 1);
        return `
          <button class="enc-choice-card tone-${tone}" type="button" data-enc-choice="${idx}">
            <span class="enc-choice-seal serif">${numeral}</span>
            <div class="enc-choice-copy">
              <strong class="enc-choice-label">${escapeHtml(choice.label)}</strong>
              <span class="enc-choice-hint">${escapeHtml(choice.hint)}</span>
            </div>
            <span class="enc-choice-arrow" aria-hidden="true">›</span>
          </button>
        `;
      })
      .join('');

    return `
      <article class="enc-scroll-card" style="--enc-accent:${enc.color}">
        <div class="enc-scroll-head">
          <span class="enc-tag-pill" style="color:${enc.color};border-color:${enc.color}">${escapeHtml(enc.tag)}</span>
          <h3 class="serif enc-story-title" style="color:${enc.color}">${escapeHtml(enc.title)}</h3>
        </div>
        <div class="enc-story-prose">
          <p>${escapeHtml(enc.story)}</p>
        </div>
        <div class="enc-choices-wrap">
          <div class="enc-choices-caption">择一念而行 · 因果自生</div>
          <div class="enc-choice-list">${choicesHtml}</div>
        </div>
      </article>
    `;
  }

  private renderOutcomeView(out: EncounterOutcomeView, remSlips: number): string {
    const rewardPills: string[] = [];
    if (out.essenceGained.gt(0)) {
      rewardPills.push(`<span class="enc-reward-pill essence">+${formatNum(out.essenceGained)} 法宝灵韵</span>`);
    }
    if (out.stonesGained.gt(0)) {
      rewardPills.push(`<span class="enc-reward-pill stone">+${formatNum(out.stonesGained)} 灵石</span>`);
    }
    if (out.herbsGained.gt(0)) {
      rewardPills.push(`<span class="enc-reward-pill herb">+${formatNum(out.herbsGained)} 灵草</span>`);
    }
    if (out.talentPtsGained > 0) {
      rewardPills.push(`<span class="enc-reward-pill star">+${out.talentPtsGained} 道果星点</span>`);
    }
    for (const el of out.elixirsGained) {
      const def = TACTICAL_ELIXIRS[el.id];
      rewardPills.push(
        `<span class="enc-reward-pill elixir" style="--pill-color:${def.color}">+${el.count} ${def.name}</span>`
      );
    }
    if (out.buff) {
      const eff = summarizeBuff(out.buff);
      rewardPills.push(
        `<span class="enc-reward-pill buff" style="--pill-color:${escapeHtml(out.buff.color)}" title="${escapeHtml(eff)}">限时天福 · ${escapeHtml(out.buff.label)} (${formatMmSs(out.buff.remainingSec)})</span>`
      );
    }
    if (out.setKarma) {
      const km = getKarmaMeta(out.setKarma);
      rewardPills.push(
        `<span class="enc-reward-pill karma" style="--pill-color:${km.color}">因果已结 · ${escapeHtml(km.label)}</span>`
      );
    }

    const rewardSectionHtml =
      rewardPills.length > 0
        ? `<div class="enc-reward-pills">${rewardPills.join('')}</div>`
        : `<div class="enc-reward-pills"><span class="enc-reward-pill">心境澄明 · 机缘已录</span></div>`;

    const karmaNoteHtml = out.karmaBonusNote
      ? `<div class="enc-karma-note">✦ ${escapeHtml(out.karmaBonusNote)}</div>`
      : '';

    const nextBtnHtml =
      remSlips > 0
        ? `<button class="act-btn gold" type="button" data-enc-next>再启下一枚玉简 (${remSlips})</button>`
        : '';

    return `
      <article class="enc-outcome-card" style="--enc-accent:${out.encounterColor}">
        <div class="enc-outcome-head">
          <span class="enc-outcome-kicker">机缘回响 · ${escapeHtml(out.encounterTitle)}</span>
          <h3 class="serif enc-outcome-title" style="color:${out.encounterColor}">${escapeHtml(out.resultTitle)}</h3>
        </div>
        <div class="enc-story-prose outcome">
          <p>${escapeHtml(out.logText)}</p>
        </div>
        ${rewardSectionHtml}
        ${karmaNoteHtml}
        <div class="enc-outcome-actions">
          ${nextBtnHtml}
          <button class="act-btn ${remSlips > 0 ? '' : 'primary'}" type="button" data-enc-close>收卷归途</button>
        </div>
      </article>
    `;
  }

  private renderEmptyView(engine: GameEngine, slips: number, karmaHistory: string[]): string {
    const save = engine.save;
    const elapsed = Math.max(0, save.encounterTimerSec ?? 0);
    const remainSec = Math.max(0, Math.ceil(ENCOUNTER_INTERVAL_SEC - elapsed));
    const arrayFocus = save.cave?.arrayFocus ?? 'qi';
    const speedBonus = CAVE_ARRAYS[arrayFocus].encounterSpeedBonus;
    const speedHint =
      speedBonus > 0 ? `（聚气悟道阵加速 +${Math.round(speedBonus * 100)}%）` : '';

    const karmaLogHtml =
      karmaHistory.length > 0
        ? `
          <div class="enc-empty-karma">
            <h4 class="serif">前尘因果录</h4>
            <div class="enc-empty-karma-grid">
              ${karmaHistory
                .map((flag) => {
                  const km = getKarmaMeta(flag);
                  return `
                    <div class="enc-karma-log-item ${km.completed ? 'done' : ''}" style="--karma-color:${km.color}">
                      <span>${km.completed ? '✓' : '✦'}</span>
                      <strong>${escapeHtml(km.label)}</strong>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : `<div class="enc-empty-karma muted">尚未在秘境中结下因果，启封玉简即可邂逅诸界机缘。</div>`;

    if (slips > 0) {
      return `
        <div class="enc-empty-card">
          <div class="enc-empty-sigil" aria-hidden="true">❖</div>
          <h3 class="serif">玉简流光已成</h3>
          <p class="enc-empty-desc">囊中尚有 <strong class="mono">${slips}</strong> 枚未启封的秘境玉简，随时可展卷观机缘。</p>
          <div class="enc-outcome-actions">
            <button class="act-btn gold" type="button" data-enc-next>启封下一枚玉简 (${slips})</button>
            <button class="act-btn" type="button" data-enc-close>暂且收卷</button>
          </div>
          ${karmaLogHtml}
        </div>
      `;
    }

    return `
      <div class="enc-empty-card">
        <div class="enc-empty-sigil" aria-hidden="true">❖</div>
        <h3 class="serif">玉简静候凝聚</h3>
        <p class="enc-empty-desc mono">
          下枚玉简凝聚中：还差 <strong>${formatMmSs(remainSec)}</strong>，或每推 50 新层必得一枚
        </p>
        ${speedHint ? `<p class="enc-empty-sub">${speedHint}</p>` : ''}
        <div class="enc-outcome-actions">
          <button class="act-btn primary" type="button" data-enc-close>收卷归途</button>
        </div>
        ${karmaLogHtml}
      </div>
    `;
  }
}
