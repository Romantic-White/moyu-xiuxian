import { getActiveSoundSynth } from '../game/audio';
import { PET_ORDER, PETS } from '../game/data';
import type { GameEngine } from '../game/engine';
import { decMax, decSub, safeDec, ZERO, type Decimal } from '../game/mathSafe';
import type {
  ArtifactInscriptionId,
  CaveArrayFocus,
  ExpeditionZoneId,
  HeavenlyVowId,
  NatalArtifactId,
  PetId,
  SectDiscipleId,
  SectDoctrineId,
  SectLawId,
  TacticalElixirId,
  TempBuffState,
} from '../game/types';
import {
  ARTIFACT_INSCRIPTIONS,
  calcBulkArtifactUpgrade,
  calcBulkCaveVeinUpgrade,
  calcBulkDiscipleUpgrade,
  calcVowStartFloor,
  calcVowTargetFloor,
  CAVE_ARRAY_ORDER,
  CAVE_ARRAYS,
  createDefaultCaveAbode,
  createDefaultNatalArtifact,
  createDefaultSectState,
  DEFAULT_SECT_NAME,
  EXPEDITION_ZONE_ORDER,
  EXPEDITION_ZONES,
  getArtifactPowerMult,
  getArtifactRealmTier,
  getCaveVeinMult,
  getElixirBrewCost,
  getMaxArtifactInscriptions,
  getMaxExpeditionSlots,
  getSectDaoYunPerMin,
  getSectPowerMult,
  getSectTotalDiscipleLevels,
  getVowCompletionMult,
  hasSectLaw,
  HEAVENLY_VOW_ORDER,
  HEAVENLY_VOWS,
  INSCRIPTION_ORDER,
  isSectUnlocked,
  isValidCaveArrayFocus,
  isValidExpeditionZoneId,
  isValidHeavenlyVowId,
  isValidInscriptionId,
  isValidNatalArtifactId,
  isValidSectDiscipleId,
  isValidSectDoctrineId,
  isValidSectLawId,
  isValidTacticalElixirId,
  NATAL_ARTIFACT_ORDER,
  NATAL_ARTIFACTS,
  pickSectAnecdotes,
  SECT_DISCIPLE_ORDER,
  SECT_DISCIPLES,
  SECT_DOCTRINE_ORDER,
  SECT_DOCTRINES,
  SECT_FOUND_WELCOME_DAOYUN,
  SECT_LAW_ORDER,
  SECT_LAWS,
  SECT_UNLOCK_FLOOR,
  TACTICAL_ELIXIR_ORDER,
  TACTICAL_ELIXIRS,
} from '../game/worldSystems';
import { formatMult, formatNum } from './format';

export type CaveModalTab = 'artifact' | 'cave' | 'expedition' | 'vow' | 'sect';

type CaveBulkMode = '1' | '10' | 'max';

const BULK_OPTIONS: ReadonlyArray<{ mode: CaveBulkMode; label: string }> = [
  { mode: '1', label: '×1' },
  { mode: '10', label: '×10' },
  { mode: 'max', label: '最高' },
];

let sectAnecdoteSeed = 0;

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

function summarizeTempBuffEffects(b: TempBuffState): string {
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

function sumElixirs(elixirs?: Partial<Record<TacticalElixirId, number>> | null): number {
  if (!elixirs) return 0;
  let total = 0;
  for (const id of TACTICAL_ELIXIR_ORDER) {
    total += Math.max(0, Math.floor(elixirs[id] ?? 0));
  }
  return total;
}

function isValidPetId(value: string): value is PetId {
  return value in PETS;
}

function isValidBulkMode(value: string): value is CaveBulkMode {
  return value === '1' || value === '10' || value === 'max';
}

function isValidCaveTab(value: string): value is CaveModalTab {
  return (
    value === 'artifact' ||
    value === 'cave' ||
    value === 'expedition' ||
    value === 'vow' ||
    value === 'sect'
  );
}

export class CaveModal {
  private activeTab: CaveModalTab = 'artifact';
  private lastRenderedTab: CaveModalTab | null = null;
  private artifactBulkMode: CaveBulkMode = '1';
  private veinBulkMode: CaveBulkMode = '1';
  private sectBulkMode: CaveBulkMode = '1';
  private draftSectName = DEFAULT_SECT_NAME;
  private draftDoctrine: SectDoctrineId = 'slack_sect';
  private selectedBenchPetId: PetId | null = null;
  private claimNotice: { text: string; expiresAt: number } | null = null;

  private hostRef: HTMLElement | null = null;
  private engineRef: GameEngine | null = null;
  private onCloseRef: (() => void) | null = null;

  private lastResHtml = '';
  private lastTabsHtml = '';
  private lastBodyHtml = '';

  private mountShell(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop" data-cave-backdrop>
        <div class="modal-card cave-modal" role="dialog" aria-modal="true" aria-label="洞天福地 · 本命至宝">
          <div class="modal-head-row cave-head-row">
            <div class="cave-title-wrap">
              <h2 class="serif">洞天福地 · 本命至宝</h2>
              <div class="cave-res-badges mono" data-cave-res></div>
            </div>
            <button class="act-btn" type="button" data-cave-close>关闭</button>
          </div>

          <div class="cave-tabs" data-cave-tabs></div>

          <div class="cave-body" data-cave-body></div>
        </div>
      </div>
    `;

    this.lastRenderedTab = null;
    this.lastResHtml = '';
    this.lastTabsHtml = '';
    this.lastBodyHtml = '';
    this.claimNotice = null;

    const backdrop = host.querySelector<HTMLElement>('[data-cave-backdrop]');
    backdrop?.addEventListener('input', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target instanceof HTMLInputElement && target.hasAttribute('data-sect-name-input')) {
        this.draftSectName = target.value;
      }
    });

    backdrop?.addEventListener('keydown', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-sect-name-input')) {
        return;
      }
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        target.blur();
        return;
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const engine = this.engineRef;
        const hostEl = this.hostRef;
        const onClose = this.onCloseRef;
        if (!engine || !hostEl || !onClose) return;
        const sound = getActiveSoundSynth() ?? engine.sound ?? null;
        const rawName = target.value.trim();
        target.blur();
        if (engine.save.sect?.founded) {
          if (rawName && engine.renameSect(rawName)) {
            this.draftSectName = engine.save.sect.name;
            sound?.playUiUpgrade();
          } else {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        } else if (isSectUnlocked(engine.save)) {
          if (engine.foundSect(rawName || DEFAULT_SECT_NAME, this.draftDoctrine)) {
            this.draftSectName = engine.save.sect?.name ?? DEFAULT_SECT_NAME;
          } else {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        }
      }
    });

    backdrop?.addEventListener('click', (ev) => {
      const sound = getActiveSoundSynth() ?? this.engineRef?.sound ?? null;
      if (ev.target === backdrop) {
        sound?.playUiClick();
        this.onCloseRef?.();
        return;
      }

      const target = ev.target as HTMLElement;
      if (target.closest('[data-cave-close]')) {
        sound?.playUiClick();
        this.onCloseRef?.();
        return;
      }

      const engine = this.engineRef;
      const hostEl = this.hostRef;
      const onClose = this.onCloseRef;
      if (!engine || !hostEl || !onClose) return;

      const tabBtn = target.closest<HTMLButtonElement>('[data-cave-tab]');
      if (tabBtn) {
        const next = tabBtn.dataset.caveTab ?? '';
        if (isValidCaveTab(next) && next !== this.activeTab) {
          sound?.playUiTab();
          this.activeTab = next;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const artBulkBtn = target.closest<HTMLButtonElement>('[data-cave-art-bulk]');
      if (artBulkBtn) {
        const mode = artBulkBtn.dataset.caveArtBulk ?? '';
        if (isValidBulkMode(mode) && mode !== this.artifactBulkMode) {
          sound?.playUiClick();
          this.artifactBulkMode = mode;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const artUpgradeBtn = target.closest<HTMLButtonElement>('[data-cave-art-upgrade]');
      if (artUpgradeBtn && !artUpgradeBtn.disabled) {
        const prevLv = engine.save.natalArtifact?.level ?? 0;
        engine.upgradeNatalArtifact(this.artifactBulkMode);
        const nextLv = engine.save.natalArtifact?.level ?? 0;
        if (nextLv > prevLv) {
          sound?.playUiUpgrade();
        } else {
          sound?.playUiClick();
        }
        this.render(hostEl, engine, onClose);
        return;
      }

      const subArtBtn = target.closest<HTMLButtonElement>('[data-cave-sub-artifact]');
      if (subArtBtn && !subArtBtn.disabled) {
        const id = subArtBtn.dataset.caveSubArtifact ?? '';
        if (isValidNatalArtifactId(id)) {
          const isSub = engine.save.sect?.subArtifactId === id;
          if (!engine.setSubArtifact(isSub ? null : id)) {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const artSelectBtn = target.closest<HTMLElement>('[data-cave-art-select]');
      if (artSelectBtn) {
        const id = artSelectBtn.dataset.caveArtSelect ?? '';
        if (isValidNatalArtifactId(id)) {
          sound?.playUiClick();
          engine.selectNatalArtifact(id);
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const inscBtn = target.closest<HTMLButtonElement>('[data-cave-inscription]');
      if (inscBtn && !inscBtn.disabled) {
        const id = inscBtn.dataset.caveInscription ?? '';
        if (isValidInscriptionId(id)) {
          const wasUnlocked = Boolean(engine.save.natalArtifact?.unlockedInscriptions.includes(id));
          const wasEquipped = Boolean(engine.save.natalArtifact?.inscriptions.includes(id));
          engine.toggleArtifactInscription(id);
          if (!wasUnlocked || !wasEquipped) {
            sound?.playUiUpgrade();
          } else {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const veinBulkBtn = target.closest<HTMLButtonElement>('[data-cave-vein-bulk]');
      if (veinBulkBtn) {
        const mode = veinBulkBtn.dataset.caveVeinBulk ?? '';
        if (isValidBulkMode(mode) && mode !== this.veinBulkMode) {
          sound?.playUiClick();
          this.veinBulkMode = mode;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const veinUpgradeBtn = target.closest<HTMLButtonElement>('[data-cave-vein-upgrade]');
      if (veinUpgradeBtn && !veinUpgradeBtn.disabled) {
        const prevLv = engine.save.cave?.veinLevel ?? 0;
        engine.upgradeCaveVein(this.veinBulkMode);
        const nextLv = engine.save.cave?.veinLevel ?? 0;
        if (nextLv > prevLv) {
          sound?.playUiUpgrade();
        } else {
          sound?.playUiClick();
        }
        this.render(hostEl, engine, onClose);
        return;
      }

      const arrayBtn = target.closest<HTMLElement>('[data-cave-array]');
      if (arrayBtn) {
        const focus = arrayBtn.dataset.caveArray ?? '';
        if (isValidCaveArrayFocus(focus)) {
          sound?.playUiClick();
          engine.setCaveArray(focus);
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const brewBtn = target.closest<HTMLButtonElement>('[data-cave-elixir-brew]');
      if (brewBtn && !brewBtn.disabled) {
        const id = brewBtn.dataset.caveElixirBrew ?? '';
        if (isValidTacticalElixirId(id)) {
          engine.brewTacticalElixir(id, 1);
          sound?.playUiUpgrade();
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const useBtn = target.closest<HTMLButtonElement>('[data-cave-elixir-use]');
      if (useBtn && !useBtn.disabled) {
        const id = useBtn.dataset.caveElixirUse ?? '';
        if (isValidTacticalElixirId(id)) {
          engine.useTacticalElixir(id);
          sound?.playUiUpgrade();
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const autoBtn = target.closest<HTMLButtonElement>('[data-cave-elixir-auto]');
      if (autoBtn) {
        const id = autoBtn.dataset.caveElixirAuto ?? '';
        if (isValidTacticalElixirId(id)) {
          engine.toggleAutoElixir(id);
          sound?.playUiClick();
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const petSelectBtn = target.closest<HTMLButtonElement>('[data-cave-exp-pet]');
      if (petSelectBtn) {
        const pid = petSelectBtn.dataset.caveExpPet ?? '';
        if (isValidPetId(pid)) {
          sound?.playUiClick();
          this.selectedBenchPetId = pid;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const dispatchBtn = target.closest<HTMLButtonElement>('[data-cave-exp-dispatch]');
      if (dispatchBtn && !dispatchBtn.disabled) {
        const raw = dispatchBtn.dataset.caveExpDispatch ?? '';
        const [zoneStr, petStr] = raw.split(':');
        if (isValidExpeditionZoneId(zoneStr) && isValidPetId(petStr)) {
          engine.dispatchExpedition(zoneStr, petStr);
          sound?.playUiUpgrade();
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const claimBtn = target.closest<HTMLButtonElement>('[data-cave-exp-claim-all]');
      if (claimBtn && !claimBtn.disabled) {
        this.handleClaimAllExpeditions(engine, sound);
        this.render(hostEl, engine, onClose);
        return;
      }

      const vowStartBtn = target.closest<HTMLButtonElement>('[data-cave-vow-start]');
      if (vowStartBtn && !vowStartBtn.disabled) {
        const vid = vowStartBtn.dataset.caveVowStart ?? '';
        if (isValidHeavenlyVowId(vid)) {
          engine.startHeavenlyVow(vid);
          sound?.playUiUpgrade();
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const vowAbandonBtn = target.closest<HTMLButtonElement>('[data-cave-vow-abandon]');
      if (vowAbandonBtn) {
        engine.abandonHeavenlyVow();
        sound?.playUiClick();
        this.render(hostEl, engine, onClose);
        return;
      }

      const draftDocBtn = target.closest<HTMLElement>('[data-sect-draft-doctrine]');
      if (draftDocBtn) {
        const did = draftDocBtn.dataset.sectDraftDoctrine ?? '';
        if (isValidSectDoctrineId(did) && did !== this.draftDoctrine) {
          sound?.playUiClick();
          this.draftDoctrine = did;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const caveActBtn = target.closest<HTMLButtonElement>('[data-cave-act]');
      if (caveActBtn && !caveActBtn.disabled) {
        const act = caveActBtn.dataset.caveAct ?? '';
        if (act === 'found-sect') {
          const nameInput = hostEl.querySelector<HTMLInputElement>('[data-sect-name-input]');
          const rawName = (nameInput?.value ?? this.draftSectName).trim() || DEFAULT_SECT_NAME;
          nameInput?.blur();
          if (engine.foundSect(rawName, this.draftDoctrine)) {
            this.draftSectName = engine.save.sect?.name ?? rawName;
          } else {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
          return;
        }
        if (act === 'rename-sect') {
          const nameInput = hostEl.querySelector<HTMLInputElement>('[data-sect-name-input]');
          const rawName = (nameInput?.value ?? this.draftSectName).trim();
          nameInput?.blur();
          if (rawName && engine.renameSect(rawName)) {
            this.draftSectName = engine.save.sect?.name ?? rawName;
            sound?.playUiUpgrade();
          } else {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
          return;
        }
        if (act === 'avg-disciples') {
          const added = engine.upgradeSectDisciplesAverage();
          if (added <= 0) {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
          return;
        }
        if (act === 'sect-spar') {
          const res = engine.triggerSectSpar();
          if (res.ok) {
            sound?.playUiUpgrade();
          } else {
            sound?.playUiClick();
          }
          sectAnecdoteSeed += 1;
          this.render(hostEl, engine, onClose);
          return;
        }
        if (act === 'refresh-anecdotes') {
          sound?.playUiClick();
          sectAnecdoteSeed += 1;
          this.render(hostEl, engine, onClose);
          return;
        }
      }

      const docSwitchBtn = target.closest<HTMLElement>('[data-sect-doctrine]');
      if (docSwitchBtn) {
        const did = docSwitchBtn.dataset.sectDoctrine ?? '';
        if (isValidSectDoctrineId(did)) {
          engine.setSectDoctrine(did);
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const sectBulkBtn = target.closest<HTMLButtonElement>('[data-cave-sect-bulk]');
      if (sectBulkBtn) {
        const mode = sectBulkBtn.dataset.caveSectBulk ?? '';
        if (isValidBulkMode(mode) && mode !== this.sectBulkMode) {
          sound?.playUiClick();
          this.sectBulkMode = mode;
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const discBtn = target.closest<HTMLButtonElement>('[data-sect-disciple]');
      if (discBtn && !discBtn.disabled) {
        const did = discBtn.dataset.sectDisciple ?? '';
        if (isValidSectDiscipleId(did)) {
          if (!engine.upgradeSectDisciple(did, this.sectBulkMode)) {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        }
        return;
      }

      const lawBtn = target.closest<HTMLButtonElement>('[data-sect-law]');
      if (lawBtn && !lawBtn.disabled) {
        const lid = lawBtn.dataset.sectLaw ?? '';
        if (isValidSectLawId(lid)) {
          if (!engine.unlockSectLaw(lid)) {
            sound?.playUiClick();
          }
          this.render(hostEl, engine, onClose);
        }
      }
    });
  }

  private handleClaimAllExpeditions(
    engine: GameEngine,
    sound: ReturnType<typeof getActiveSoundSynth>
  ): void {
    const save = engine.save;
    const prevCave = save.cave ?? createDefaultCaveAbode();
    const now = Date.now();
    const readyBefore = prevCave.expeditions.filter(
      (ex) => now >= ex.startedAt + ex.durationSec * 1000
    ).length;
    const prevCount = prevCave.expeditions.length;
    const prevHerbs = safeDec(save.herbs, 0);
    const prevStones = safeDec(save.stones, 0);
    const prevEssence = safeDec(save.artifactEssence, 0);
    const prevSlips = save.encounterSlips ?? 0;
    const prevElixirTotal = sumElixirs(prevCave.elixirs);

    const res: unknown = engine.claimAllExpeditions();

    const afterCave = engine.save.cave ?? createDefaultCaveAbode();
    const claimedByDiff = Math.max(0, prevCount - afterCave.expeditions.length);
    const claimedCount =
      claimedByDiff > 0 ? claimedByDiff : typeof res === 'number' ? res : readyBefore;

    if (claimedCount <= 0) {
      sound?.playUiClick();
      return;
    }

    sound?.playUiUpgrade();

    const dHerbs = decMax(ZERO, decSub(safeDec(save.herbs, 0), prevHerbs));
    const dStones = decMax(ZERO, decSub(safeDec(save.stones, 0), prevStones));
    const dEssence = decMax(ZERO, decSub(safeDec(save.artifactEssence, 0), prevEssence));
    const dSlips = Math.max(0, (save.encounterSlips ?? 0) - prevSlips);
    const dElixirs = Math.max(0, sumElixirs(afterCave.elixirs) - prevElixirTotal);

    const parts: string[] = [];
    if (dEssence.gt(0)) parts.push(`+${formatNum(dEssence)} 灵韵`);
    if (dHerbs.gt(0)) parts.push(`+${formatNum(dHerbs)} 灵草`);
    if (dStones.gt(0)) parts.push(`+${formatNum(dStones)} 灵石`);
    if (dElixirs > 0) parts.push(`+${dElixirs} 战术灵丹`);
    if (dSlips > 0) parts.push(`+${dSlips} 奇遇玉简`);

    this.claimNotice = {
      text:
        parts.length > 0
          ? `巡山丰收（${claimedCount} 队归来）：${parts.join(' · ')}`
          : `巡山归来（${claimedCount} 队已收菜入库）`,
      expiresAt: Date.now() + 8000,
    };
  }

  render(
    host: HTMLElement,
    engine: GameEngine,
    onClose: () => void,
    initialTab?: CaveModalTab
  ): void {
    this.hostRef = host;
    this.engineRef = engine;
    this.onCloseRef = onClose;

    const isFreshMount = !host.querySelector('[data-cave-backdrop]');
    if (isFreshMount) {
      if (initialTab && isValidCaveTab(initialTab)) {
        this.activeTab = initialTab;
      }
      this.mountShell(host);
    }

    const modalEl = host.querySelector<HTMLElement>('.cave-modal');
    const bodyEl = host.querySelector<HTMLElement>('[data-cave-body]');
    const sameTab = this.lastRenderedTab === this.activeTab;
    const prevBodyScroll = sameTab ? (bodyEl?.scrollTop ?? 0) : 0;
    const prevModalScroll = sameTab ? (modalEl?.scrollTop ?? 0) : 0;
    this.lastRenderedTab = this.activeTab;

    const save = engine.save;
    const essence = safeDec(save.artifactEssence, 0);
    const stones = safeDec(save.stones, 0);
    const herbs = safeDec(save.herbs, 0);
    const art = save.natalArtifact ?? createDefaultNatalArtifact();
    const cave = save.cave ?? createDefaultCaveAbode();
    const sect = save.sect ?? createDefaultSectState();
    const daoYun = safeDec(sect.daoYun, 0);
    const completedVows = save.completedVows ?? [];
    const activeVow = save.activeVow ?? null;

    const activeInput = document.activeElement;
    const isTypingInCave =
      activeInput instanceof HTMLInputElement &&
      host.contains(activeInput) &&
      activeInput.hasAttribute('data-sect-name-input');
    if (isFreshMount && sect.founded && sect.name) {
      this.draftSectName = sect.name;
    }

    const resHtml = `
      <span class="cave-res-pill essence">法宝灵韵 ${formatNum(essence)}</span>
      <span class="cave-res-pill stone">灵石 ${formatNum(stones)}</span>
      <span class="cave-res-pill herb">灵草 ${formatNum(herbs)}</span>
      ${sect.founded ? `<span class="cave-res-pill daoyun">宗门道韵 ${formatNum(daoYun)}</span>` : ''}
    `;

    const artNextPlan = calcBulkArtifactUpgrade(art.level, essence, '1');
    const anyInscAffordable = INSCRIPTION_ORDER.some(
      (id) => !art.unlockedInscriptions.includes(id) && essence.gte(ARTIFACT_INSCRIPTIONS[id].costEssence)
    );
    const artifactReady = artNextPlan.canAfford || anyInscAffordable;

    const veinNextPlan = calcBulkCaveVeinUpgrade(cave.veinLevel, stones, '1');
    const caveReady = veinNextPlan.canAfford;

    const now = Date.now();
    const readyExpeditions = cave.expeditions.filter(
      (ex) => now >= ex.startedAt + ex.durationSec * 1000
    ).length;

    const sectUnlocked = isSectUnlocked(save);
    const anyLawAffordable =
      sect.founded &&
      SECT_LAW_ORDER.some(
        (id) => !sect.laws.includes(id) && daoYun.gte(SECT_LAWS[id].costDaoYun)
      );
    const anyDiscipleAffordable =
      sect.founded &&
      SECT_DISCIPLE_ORDER.some(
        (id) => calcBulkDiscipleUpgrade(sect.disciples[id] ?? 0, daoYun, '1').canAfford
      );

    const tabs: Array<{
      id: CaveModalTab;
      label: string;
      badge?: string;
      badgeTone?: 'gold' | 'jade';
      dot?: boolean;
    }> = [
      {
        id: 'artifact',
        label: '本命至宝',
        badge: artNextPlan.canAfford
          ? `Lv.${art.level} · 可升`
          : anyInscAffordable
            ? `Lv.${art.level} · 可悟`
            : `Lv.${art.level}`,
        badgeTone: artifactReady ? 'gold' : undefined,
        dot: artifactReady,
      },
      { id: 'cave', label: '洞府灵脉与丹炉', badge: `灵脉${cave.veinLevel}`, dot: caveReady },
      {
        id: 'expedition',
        label: '灵兽巡山',
        badge:
          readyExpeditions > 0
            ? `可收菜 ${readyExpeditions}`
            : `${cave.expeditions.length}/${engine.stats.maxExpeditionSlots ?? getMaxExpeditionSlots(save)}`,
        badgeTone: readyExpeditions > 0 ? 'jade' : undefined,
        dot: readyExpeditions > 0,
      },
      {
        id: 'vow',
        label: '天道誓约',
        badge: activeVow ? '誓约中' : `${completedVows.length}/${HEAVENLY_VOW_ORDER.length}`,
        dot: activeVow !== null,
      },
      {
        id: 'sect',
        label: '开宗立派',
        badge: sect.founded
          ? `${sect.laws.length}/${SECT_LAW_ORDER.length} 法则`
          : sectUnlocked
            ? '可立宗'
            : `${SECT_UNLOCK_FLOOR}层解锁`,
        badgeTone: (!sect.founded && sectUnlocked) || anyLawAffordable ? 'gold' : undefined,
        dot: (!sect.founded && sectUnlocked) || anyLawAffordable || anyDiscipleAffordable,
      },
    ];

    const tabsHtml = tabs
      .map((t) => {
        const badgeStyle =
          t.badgeTone === 'jade'
            ? ' style="border-color:rgba(104,240,207,0.58);color:#9bf7dd;background:rgba(46,160,124,0.22)"'
            : t.badgeTone === 'gold'
              ? ' style="border-color:rgba(242,202,118,0.55);color:#ffe7a3;background:rgba(222,176,90,0.18)"'
              : '';
        return `
          <button class="cave-tab ${this.activeTab === t.id ? 'active' : ''}" type="button" data-cave-tab="${t.id}">
            <span class="cave-tab-label">${t.label}${t.dot ? '<span class="cave-tab-dot"></span>' : ''}</span>
            ${t.badge ? `<span class="cave-tab-badge mono"${badgeStyle}>${t.badge}</span>` : ''}
          </button>
        `;
      })
      .join('');

    let bodyHtml = '';
    if (this.activeTab === 'artifact') {
      bodyHtml = this.renderArtifactTab(engine, essence);
    } else if (this.activeTab === 'cave') {
      bodyHtml = this.renderCaveTab(engine, stones, herbs);
    } else if (this.activeTab === 'expedition') {
      bodyHtml = this.renderExpeditionTab(engine, now);
    } else if (this.activeTab === 'vow') {
      bodyHtml = this.renderVowTab(engine);
    } else {
      bodyHtml = this.renderSectTab(engine, daoYun);
    }

    const resEl = host.querySelector<HTMLElement>('[data-cave-res]');
    if (resEl && resHtml !== this.lastResHtml) {
      this.lastResHtml = resHtml;
      resEl.innerHTML = resHtml;
    }

    const tabsEl = host.querySelector<HTMLElement>('[data-cave-tabs]');
    if (tabsEl && tabsHtml !== this.lastTabsHtml) {
      this.lastTabsHtml = tabsHtml;
      tabsEl.innerHTML = tabsHtml;
    }
    if (!sameTab && tabsEl) {
      const activeTabBtn = tabsEl.querySelector<HTMLElement>('.cave-tab.active');
      activeTabBtn?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    }

    if (bodyEl && (!isTypingInCave || !sameTab)) {
      if (bodyHtml !== this.lastBodyHtml) {
        this.lastBodyHtml = bodyHtml;
        bodyEl.innerHTML = bodyHtml;
      }
      bodyEl.scrollTop = sameTab ? prevBodyScroll : 0;
    }
    if (modalEl && (!isTypingInCave || !sameTab)) {
      modalEl.scrollTop = sameTab ? prevModalScroll : 0;
    }
  }

  private renderArtifactTab(engine: GameEngine, essence: Decimal): string {
    const save = engine.save;
    const art = save.natalArtifact ?? createDefaultNatalArtifact();
    const curDef = NATAL_ARTIFACTS[art.id];
    const tier = getArtifactRealmTier(art.level);
    const artMult = safeDec(engine.stats.artifactMult, 0).gt(0)
      ? engine.stats.artifactMult
      : getArtifactPowerMult(art.level);
    const plan = calcBulkArtifactUpgrade(art.level, essence, this.artifactBulkMode);
    const maxInsc = engine.stats.maxArtifactInscriptions ?? getMaxArtifactInscriptions(save);

    const bulkBtnsHtml = BULK_OPTIONS.map(
      (opt) => `
        <button class="cave-bulk-btn ${this.artifactBulkMode === opt.mode ? 'active' : ''}" type="button" data-cave-art-bulk="${opt.mode}"
                style="min-height:32px;min-width:38px;padding:6px 11px;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation">
          ${opt.label}
        </button>
      `
    ).join('');

    const tierProgressText =
      tier.nextLevel !== null ? `距下一品阶 Lv.${tier.nextLevel}` : '已臻鸿蒙道器巅峰';

    const hasDualArtifact = hasSectLaw(save, 'dual_artifact');
    const subArtId =
      hasDualArtifact &&
      save.sect?.subArtifactId &&
      isValidNatalArtifactId(save.sect.subArtifactId) &&
      save.sect.subArtifactId !== art.id
        ? save.sect.subArtifactId
        : null;
    const subArtDef = subArtId ? NATAL_ARTIFACTS[subArtId] : null;

    const selectorCardsHtml = NATAL_ARTIFACT_ORDER.map((id: NatalArtifactId) => {
      const def = NATAL_ARTIFACTS[id];
      const isSelected = art.id === id;
      const isSub = subArtId === id;
      const subBtnHtml =
        hasDualArtifact && !isSelected
          ? `
            <div class="cave-art-card-foot">
              <span class="cave-art-tag">${isSub ? '双宝法则已共鸣' : '可兼任副至宝'}</span>
              <button class="sub-artifact-btn ${isSub ? 'active' : ''}" type="button" data-cave-sub-artifact="${id}">
                ${isSub ? '副宝共鸣中 (50%)' : '设为副宝'}
              </button>
            </div>
          `
          : '';
      return `
        <article class="cave-artifact-card ${isSelected ? 'active' : ''}" data-cave-art-select="${id}"
                style="--art-accent:${def.color};--art-glow:${def.glow}">
          <div class="cave-art-card-head">
            <span class="cave-art-icon" aria-hidden="true">${def.icon}</span>
            <div class="cave-art-card-titles">
              <strong style="color:${def.color}">${def.name}</strong>
              <span class="cave-art-tag">${def.tag}</span>
            </div>
            <span class="cave-art-state ${isSelected ? 'equipped' : ''}">${isSelected ? '御使中' : '切换'}</span>
          </div>
          <div class="cave-art-passive">${def.passiveSummary}</div>
          <div class="cave-art-burst">
            <strong>${def.burstName}</strong>（${def.burstIntervalSec}s）：${def.burstDesc}
          </div>
          ${subBtnHtml}
        </article>
      `;
    }).join('');

    const slotsFull = art.inscriptions.length >= maxInsc;
    const inscriptionCardsHtml = INSCRIPTION_ORDER.map((id: ArtifactInscriptionId) => {
      const def = ARTIFACT_INSCRIPTIONS[id];
      const isUnlocked = art.unlockedInscriptions.includes(id);
      const isEquipped = art.inscriptions.includes(id);
      const canAfford = essence.gte(def.costEssence);

      let btnClass = 'mini-act-btn';
      let btnLabel = '';
      let btnDisabled = false;
      let btnTitle = '';

      if (!isUnlocked) {
        btnClass += canAfford ? ' gold' : '';
        btnLabel = `参悟 · ${formatNum(def.costEssence)} 灵韵`;
        btnDisabled = !canAfford;
        btnTitle = canAfford
          ? '消耗法宝灵韵参悟真言；若有空槽将自动镶嵌'
          : `还差 ${formatNum(decSub(safeDec(def.costEssence, 0), essence))} 法宝灵韵`;
      } else if (isEquipped) {
        btnClass += ' primary active';
        btnLabel = '已镶嵌';
        btnTitle = '点击卸下该道真言';
      } else if (slotsFull) {
        btnLabel = '槽位已满';
        btnDisabled = true;
        btnTitle = '真言槽位已满，请先卸下一道已镶嵌真言';
      } else {
        btnClass += ' primary';
        btnLabel = '镶嵌';
        btnTitle = '将此真言镶嵌至本命法宝';
      }

      return `
        <article class="cave-inscription-card ${isEquipped ? 'equipped' : isUnlocked ? 'unlocked' : 'locked'}" style="--insc-color:${def.color}">
          <div class="cave-insc-head">
            <div class="cave-insc-title-wrap">
              <strong style="color:${isUnlocked ? def.color : 'var(--ink-primary)'}">${def.name}</strong>
              <span class="cave-insc-tag">${def.tag}</span>
            </div>
            <button class="${btnClass}" type="button" data-cave-inscription="${id}"
                    title="${escapeHtml(btnTitle)}" ${btnDisabled ? 'disabled' : ''}>
              ${btnLabel}
            </button>
          </div>
          <p class="cave-insc-desc">${def.desc}</p>
        </article>
      `;
    }).join('');

    return `
      <section class="cave-artifact-hero" style="--art-accent:${curDef.color};--art-glow:${curDef.glow}">
        <div class="cave-hero-main">
          <div class="cave-hero-emblem" aria-hidden="true">${curDef.icon}</div>
          <div class="cave-hero-info">
            <div class="cave-hero-title-row">
              <h3 class="serif" style="color:${curDef.color}">${curDef.name}</h3>
              <span class="cave-tier-badge" style="color:${tier.color};border-color:${tier.color}">${tier.name}</span>
              <span class="cave-level-pill mono">Lv.${art.level}</span>
              <span class="cave-mult-pill mono">至宝倍率 ${formatMult(artMult)}</span>
            </div>
            <p class="cave-hero-desc">${curDef.desc}</p>
            <div class="cave-hero-meta">
              <span class="cave-hero-chip">被动：${curDef.passiveSummary}</span>
              <span class="cave-hero-chip burst">共鸣 · ${curDef.burstName}（${curDef.burstIntervalSec}s）：${curDef.burstDesc}</span>
              ${
                subArtDef
                  ? `<span class="cave-hero-chip burst" style="border-color:rgba(212,160,255,0.52);color:#f3d6ff">副宝共鸣 (50%)：${subArtDef.icon} ${subArtDef.name} · ${subArtDef.passiveSummary}</span>`
                  : hasDualArtifact
                    ? `<span class="cave-hero-chip" style="border-color:rgba(212,160,255,0.34);color:#dfbeff">已悟「本命双宝共鸣」：可在下方任选一件副至宝共享 50% 属性</span>`
                    : ''
              }
            </div>
          </div>
        </div>
        <div class="cave-upgrade-bar">
          <div class="cave-bulk-group">
            <span class="cave-bulk-hint mono">${tierProgressText}</span>
            <div class="cave-bulk-btns">${bulkBtnsHtml}</div>
          </div>
          <button class="act-btn gold cave-cta-btn" type="button" data-cave-art-upgrade ${!plan.canAfford || plan.count <= 0 ? 'disabled' : ''}>
            祭炼至宝 +${plan.count} · ${formatNum(plan.cost)} 灵韵
          </button>
        </div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">五大本命法相</h4>
          <span class="cave-section-sub">随时无损切换御使法相，温养等级与真言完全继承</span>
        </div>
        <div class="cave-artifact-grid">${selectorCardsHtml}</div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">器灵真言 <span class="mono cave-slot-counter">${art.inscriptions.length} / ${maxInsc} 槽</span></h4>
          <span class="cave-section-sub">基础 1 槽 · 法宝 Lv.25 解锁第 2 槽 · 「孤剑登天」誓约解锁第 3 槽</span>
        </div>
        <div class="cave-inscription-grid">${inscriptionCardsHtml}</div>
      </section>
    `;
  }

  private renderCaveTab(engine: GameEngine, stones: Decimal, herbs: Decimal): string {
    const save = engine.save;
    const cave = save.cave ?? createDefaultCaveAbode();
    const veinMult = safeDec(engine.stats.caveMult, 0).gt(0)
      ? engine.stats.caveMult
      : getCaveVeinMult(cave.veinLevel);
    const veinPlan = calcBulkCaveVeinUpgrade(cave.veinLevel, stones, this.veinBulkMode);

    const veinBulkHtml = BULK_OPTIONS.map(
      (opt) => `
        <button class="cave-bulk-btn ${this.veinBulkMode === opt.mode ? 'active' : ''}" type="button" data-cave-vein-bulk="${opt.mode}"
                style="min-height:32px;min-width:38px;padding:6px 11px;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation">
          ${opt.label}
        </button>
      `
    ).join('');

    const veinMilestoneHint =
      cave.veinLevel < 10
        ? `灵脉达 Lv.10 额外解锁第 2 巡山槽位（当前 ${cave.veinLevel}/10）`
        : '已激活双巡山槽位 · 持续温养可无限放大洞府底蕴倍率';

    const arrayCardsHtml = CAVE_ARRAY_ORDER.map((focus: CaveArrayFocus) => {
      const def = CAVE_ARRAYS[focus];
      const isActive = cave.arrayFocus === focus;
      return `
        <button class="cave-array-card ${isActive ? 'active' : ''}" type="button" data-cave-array="${focus}"
                style="--arr-color:${def.color}">
          <div class="cave-array-head">
            <strong style="color:${def.color}">${def.name}</strong>
            <span class="cave-array-pill ${isActive ? 'on' : ''}">${isActive ? '运转中' : '切换'}</span>
          </div>
          <p class="cave-array-desc">${def.desc}</p>
        </button>
      `;
    }).join('');

    const activeBuffs = (save.tempBuffs ?? []).filter((b) => b && b.remainingSec > 0);
    const buffsStripHtml =
      activeBuffs.length > 0
        ? activeBuffs
            .map((b) => {
              const effText = summarizeTempBuffEffects(b);
              return `
                <div class="cave-buff-pill" style="--buff-color:${escapeHtml(b.color)}" title="${escapeHtml(effText)}">
                  <span class="cave-buff-dot"></span>
                  <strong>${escapeHtml(b.label)}</strong>
                  ${effText ? `<span class="cave-buff-eff">${escapeHtml(effText)}</span>` : ''}
                  <span class="cave-buff-time mono">${formatMmSs(b.remainingSec)}</span>
                </div>
              `;
            })
            .join('')
        : `<span class="cave-buff-empty">当前暂无生效中的灵丹或奇遇天福</span>`;

    const elixirCardsHtml = TACTICAL_ELIXIR_ORDER.map((id: TacticalElixirId) => {
      const def = TACTICAL_ELIXIRS[id];
      const owned = cave.elixirs[id] ?? 0;
      const autoOn = Boolean(cave.autoElixirs[id]);
      const cost = getElixirBrewCost(id, save.floor);
      const canBrew = herbs.gte(cost.herbs) && stones.gte(cost.stones);

      return `
        <article class="cave-elixir-card" style="--elixir-color:${def.color}">
          <div class="cave-elixir-head">
            <div class="cave-elixir-title">
              <strong style="color:${def.color}">${def.name}</strong>
              <span class="cave-elixir-dur mono">${Math.round(def.durationSec / 60)}分钟</span>
            </div>
            <span class="cave-elixir-stock mono ${owned > 0 ? 'has-stock' : ''}">库存 ${owned}</span>
          </div>
          <p class="cave-elixir-desc">${def.desc}</p>
          <div class="cave-elixir-cost mono">
            炼丹消耗：<span>${formatNum(cost.herbs)} 灵草</span> · <span>${formatNum(cost.stones)} 灵石</span>
          </div>
          <div class="cave-elixir-actions">
            <button class="mini-act-btn ${canBrew ? 'primary' : ''}" type="button" data-cave-elixir-brew="${id}" ${!canBrew ? 'disabled' : ''}>
              炼制
            </button>
            <button class="mini-act-btn ${owned > 0 ? 'gold' : ''}" type="button" data-cave-elixir-use="${id}" ${owned <= 0 ? 'disabled' : ''}>
              服丹
            </button>
            <button class="mini-act-btn cave-auto-toggle ${autoOn ? 'active' : ''}" type="button" data-cave-elixir-auto="${id}"
                    title="遭遇妖王/历练首领时自动服用（有库存且未生效时触发）">
              Boss自动服：${autoOn ? '开' : '关'}
            </button>
          </div>
        </article>
      `;
    }).join('');

    return `
      <section class="cave-vein-card">
        <div class="cave-vein-top">
          <div>
            <div class="cave-hero-title-row">
              <h3 class="serif">洞府灵脉</h3>
              <span class="cave-level-pill mono">Lv.${cave.veinLevel}</span>
              <span class="cave-mult-pill mono">洞府底蕴 ${formatMult(veinMult)}</span>
            </div>
            <p class="cave-section-sub">${veinMilestoneHint}</p>
          </div>
          <div class="cave-upgrade-bar compact">
            <div class="cave-bulk-btns">${veinBulkHtml}</div>
            <button class="act-btn gold cave-cta-btn" type="button" data-cave-vein-upgrade ${!veinPlan.canAfford || veinPlan.count <= 0 ? 'disabled' : ''}>
              温养灵脉 +${veinPlan.count} · ${formatNum(veinPlan.cost)} 灵石
            </button>
          </div>
        </div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">聚灵护洞四象阵</h4>
          <span class="cave-section-sub">随时切换阵眼偏向，即时生效</span>
        </div>
        <div class="cave-array-grid">${arrayCardsHtml}</div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">异火战术丹炉</h4>
          <span class="cave-section-sub">炼制高阶短效战术灵丹，支持迎战妖王自动服丹</span>
        </div>
        <div class="cave-buff-strip">${buffsStripHtml}</div>
        <div class="cave-elixir-grid">${elixirCardsHtml}</div>
      </section>
    `;
  }

  private renderExpeditionTab(engine: GameEngine, now: number): string {
    const save = engine.save;
    const cave = save.cave ?? createDefaultCaveAbode();
    const expeditions = cave.expeditions ?? [];
    const maxSlots = engine.stats.maxExpeditionSlots ?? getMaxExpeditionSlots(save);

    const readyCount = expeditions.filter(
      (ex) => now >= ex.startedAt + ex.durationSec * 1000
    ).length;

    const activePetSet = new Set<PetId>(save.activePets ?? []);
    const busyPetSet = new Set<PetId>(expeditions.map((ex) => ex.petId));
    const ownedPets = PET_ORDER.filter((id) => (save.pets[id] ?? 0) > 0);
    const benchPets = ownedPets.filter((id) => !activePetSet.has(id) && !busyPetSet.has(id));

    if (
      this.selectedBenchPetId === null ||
      !benchPets.includes(this.selectedBenchPetId)
    ) {
      this.selectedBenchPetId = benchPets[0] ?? null;
    }
    const pickedPetId = this.selectedBenchPetId;

    const showNotice = this.claimNotice !== null && now < this.claimNotice.expiresAt;
    const noticeHtml = showNotice
      ? `<div class="cave-claim-toast">${escapeHtml(this.claimNotice!.text)}</div>`
      : '';

    const activeCardsHtml =
      expeditions.length > 0
        ? expeditions
            .map((ex) => {
              const zone = EXPEDITION_ZONES[ex.zoneId];
              const pet = PETS[ex.petId];
              const petLv = save.pets[ex.petId] ?? 1;
              const elapsedSec = Math.max(0, (now - ex.startedAt) / 1000);
              const remainSec = Math.max(0, Math.ceil(ex.durationSec - elapsedSec));
              const pct = Math.min(100, Math.round((elapsedSec / Math.max(1, ex.durationSec)) * 100));
              const isDone = remainSec <= 0;

              return `
                <article class="cave-exp-active-card ${isDone ? 'ready' : ''}" style="--zone-color:${zone.color}">
                  <div class="cave-exp-active-head">
                    <div class="cave-exp-pet-info">
                      <strong style="color:${pet.color}">${pet.name}</strong>
                      <span class="mono cave-exp-pet-lv">Lv.${petLv}</span>
                      <span class="cave-exp-arrow">→</span>
                      <strong style="color:${zone.color}">${zone.name}</strong>
                    </div>
                    <span class="cave-exp-status mono ${isDone ? 'done' : ''}">
                      ${isDone ? '可收菜！' : `剩余 ${formatMmSs(remainSec)}`}
                    </span>
                  </div>
                  <div class="cave-exp-progress-track">
                    <div class="cave-exp-progress-fill" style="width:${pct}%"></div>
                  </div>
                </article>
              `;
            })
            .join('')
        : `<div class="cave-exp-empty">当前暂无灵兽巡山。挑选闲置灵兽并选择下方秘境，即可一键派出寻宝。</div>`;

    let benchHtml = '';
    if (benchPets.length > 0) {
      benchHtml = `
        <div class="cave-bench-list">
          ${benchPets
            .map((pid) => {
              const p = PETS[pid];
              const lv = save.pets[pid] ?? 1;
              const selected = pid === pickedPetId;
              return `
                <button class="cave-bench-chip ${selected ? 'active' : ''}" type="button" data-cave-exp-pet="${pid}"
                        style="--pet-color:${p.color};min-height:32px;padding:6px 12px;touch-action:manipulation">
                  <span class="cave-bench-dot"></span>
                  <strong>${p.name}</strong>
                  <span class="mono">Lv.${lv}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `;
    } else if (ownedPets.length === 0) {
      benchHtml = `<div class="cave-exp-tip">尚未解锁任何灵兽，请先在「技能 → 灵兽」中契约灵兽后再派往巡山。</div>`;
    } else if (busyPetSet.size === 0 || ownedPets.every((id) => activePetSet.has(id))) {
      benchHtml = `<div class="cave-exp-tip">当前已解锁灵兽均在出战，解锁更多灵兽或下阵闲置灵兽即可派往巡山</div>`;
    } else {
      benchHtml = `<div class="cave-exp-tip">所有闲置灵兽均已在巡山途中，耐心等待收菜或解锁更多灵兽扩充编队。</div>`;
    }

    const slotsFull = expeditions.length >= maxSlots;
    const zonesHtml = EXPEDITION_ZONE_ORDER.map((zoneId: ExpeditionZoneId) => {
      const z = EXPEDITION_ZONES[zoneId];
      const mins = Math.round(z.durationSec / 60);
      const canDispatch = !slotsFull && pickedPetId !== null;
      const btnText = slotsFull
        ? '巡山槽位已满'
        : pickedPetId
          ? `派【${PETS[pickedPetId].name}】巡山`
          : '无闲置灵兽';

      return `
        <article class="cave-exp-zone-card" style="--zone-color:${z.color}">
          <div class="cave-zone-head">
            <strong style="color:${z.color}">${z.name}</strong>
            <span class="cave-zone-dur mono">${mins} 分钟</span>
          </div>
          <p class="cave-zone-desc">${z.desc}</p>
          <div class="cave-zone-rewards">
            <span class="cave-zone-chip main">${z.rewardSummary}</span>
            ${z.elixirChance > 0 ? `<span class="cave-zone-chip mono">灵丹 ${Math.round(z.elixirChance * 100)}%</span>` : ''}
            ${z.slipChance > 0 ? `<span class="cave-zone-chip mono">玉简 ${Math.round(z.slipChance * 100)}%</span>` : ''}
          </div>
          <button class="mini-act-btn ${canDispatch ? 'primary' : ''}" type="button"
                  data-cave-exp-dispatch="${zoneId}:${pickedPetId ?? ''}" ${!canDispatch ? 'disabled' : ''}>
            ${btnText}
          </button>
        </article>
      `;
    }).join('');

    return `
      <section class="cave-exp-header">
        <div>
          <div class="cave-hero-title-row">
            <h3 class="serif">灵兽巡山</h3>
            <span class="cave-level-pill mono">编队 ${expeditions.length} / ${maxSlots}</span>
          </div>
          <p class="cave-section-sub">闲置灵兽外出探寻秘境，归来带回灵草、灵韵、战术灵丹与奇遇玉简（灵脉 Lv.10 / 「无丹问道」各 +1 槽）</p>
        </div>
        <button class="act-btn ${readyCount > 0 ? 'gold' : ''}" type="button" data-cave-exp-claim-all ${readyCount === 0 ? 'disabled' : ''}>
          ${readyCount > 0 ? `一键收菜 (${readyCount})` : '一键收菜'}
        </button>
      </section>

      ${noticeHtml}

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">巡山进行中</h4>
        </div>
        <div class="cave-exp-active-list">${activeCardsHtml}</div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">选择闲置灵兽</h4>
          <span class="cave-section-sub">仅展示已解锁、未上阵且未巡山的灵兽</span>
        </div>
        ${benchHtml}
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">四大巡山秘境</h4>
        </div>
        <div class="cave-exp-zone-grid">${zonesHtml}</div>
      </section>
    `;
  }

  private renderVowTab(engine: GameEngine): string {
    const save = engine.save;
    const completed = save.completedVows ?? [];
    const activeVow = save.activeVow ?? null;
    const vowMult = safeDec(engine.stats.vowMult, 0).gt(0)
      ? engine.stats.vowMult
      : getVowCompletionMult(completed.length);
    const maxFloor = save.maxFloor ?? 1;
    const floor = save.floor ?? 1;
    const ascensionCount = save.ascensionCount ?? 0;
    const canTry = maxFloor >= 30 || ascensionCount >= 1;

    const readinessNote =
      ascensionCount < 1 && maxFloor < 50
        ? `<div class="cave-vow-advisory">建议达第 50 层或飞升后挑战（满第 30 层即可尝鲜立誓，立誓不清装备与境界，随时可无损放弃）</div>`
        : '';

    let activeBannerHtml = '';
    if (activeVow) {
      const activeDef = HEAVENLY_VOWS[activeVow.id];
      const pct = Math.min(100, Math.max(0, Math.round((floor / Math.max(1, activeVow.targetFloor)) * 100)));
      activeBannerHtml = `
        <section class="cave-vow-active-banner" style="--vow-color:${activeDef.color}">
          <div class="cave-vow-active-info">
            <div class="cave-hero-title-row">
              <strong class="serif" style="color:${activeDef.color}">当前誓约：${activeDef.name}</strong>
              <span class="cave-level-pill mono">进度 ${floor} / ${activeVow.targetFloor} 层</span>
            </div>
            <p class="cave-vow-active-rule">${activeDef.restrictionText}</p>
            <div class="cave-exp-progress-track">
              <div class="cave-exp-progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
          <button class="act-btn danger-btn" type="button" data-cave-vow-abandon>随时放弃誓约</button>
        </section>
      `;
    }

    const vowCardsHtml = HEAVENLY_VOW_ORDER.map((id: HeavenlyVowId) => {
      const def = HEAVENLY_VOWS[id];
      const isDone = completed.includes(id);
      const isActive = activeVow?.id === id;
      const targetFloor =
        isActive && activeVow ? activeVow.targetFloor : calcVowTargetFloor(id, save);
      const startFloor = calcVowStartFloor(id, save);

      let statusHtml = `<span class="cave-vow-badge pending">待证道</span>`;
      if (isActive) {
        statusHtml = `<span class="cave-vow-badge active">誓约进行中</span>`;
      } else if (isDone) {
        statusHtml = `<span class="cave-vow-badge done">已证道 ✓</span>`;
      }

      let btnLabel = '立誓挑战';
      let btnDisabled = false;
      let btnClass = 'mini-act-btn';
      if (isActive) {
        btnLabel = '誓约进行中';
        btnDisabled = true;
      } else if (isDone) {
        btnLabel = '已证道 ✓';
        btnDisabled = true;
      } else if (activeVow !== null) {
        btnLabel = '需先结束当前誓约';
        btnDisabled = true;
      } else if (!canTry) {
        btnLabel = '需达第 30 层';
        btnDisabled = true;
      } else {
        btnClass += ' gold';
      }

      return `
        <article class="cave-vow-card ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" style="--vow-color:${def.color}">
          <div class="cave-vow-card-head">
            <div class="cave-vow-title-wrap">
              <strong style="color:${def.color}">${def.name}</strong>
              <span class="cave-vow-tag">${def.tag}</span>
            </div>
            ${statusHtml}
          </div>
          <div class="cave-vow-rows">
            <div class="cave-vow-row">
              <span class="cave-vow-row-label">誓约束缚</span>
              <span class="cave-vow-row-val">${def.restrictionText}</span>
            </div>
            <div class="cave-vow-row">
              <span class="cave-vow-row-label">目标层数</span>
              <span class="cave-vow-row-val mono">目标第 ${targetFloor} 层 <small>（起跑第 ${startFloor} 层）</small></span>
            </div>
            <div class="cave-vow-row reward">
              <span class="cave-vow-row-label">永久天道赐福</span>
              <span class="cave-vow-row-val">${def.rewardText}</span>
            </div>
          </div>
          <div class="cave-vow-card-foot">
            <span class="cave-vow-mult-hint mono">证道额外 +×1.45 全局倍率</span>
            <button class="${btnClass}" type="button" data-cave-vow-start="${id}" ${btnDisabled ? 'disabled' : ''}>
              ${btnLabel}
            </button>
          </div>
        </article>
      `;
    }).join('');

    return `
      <section class="cave-vow-header">
        <div class="cave-hero-title-row">
          <h3 class="serif">天道誓约</h3>
          <span class="cave-level-pill mono">已证道 ${completed.length} / ${HEAVENLY_VOW_ORDER.length}</span>
          <span class="cave-mult-pill mono">全局誓约倍率 ${formatMult(vowMult)}</span>
        </div>
        <p class="cave-section-sub">以严苛戒律问鼎天道：立誓不清空境界与装备，每证道 1 项永久解锁规则特权并叠加 ×1.45 独立乘区。</p>
      </section>

      ${readinessNote}
      ${activeBannerHtml}

      <div class="cave-vow-grid">${vowCardsHtml}</div>
    `;
  }

  private renderSectTab(engine: GameEngine, daoYun: Decimal): string {
    const save = engine.save;
    const sect = save.sect ?? createDefaultSectState();
    const unlocked = isSectUnlocked(save);

    if (!sect.founded) {
      const selectedDoc = SECT_DOCTRINES[this.draftDoctrine] ?? SECT_DOCTRINES.slack_sect;
      const statusText = unlocked
        ? `已达立宗机缘！创立即赠 ${SECT_FOUND_WELCOME_DAOYUN} 宗门道韵`
        : `达到第 ${SECT_UNLOCK_FLOOR} 层或完成首次兵解飞升即可立宗（当前最高第 ${save.maxFloor} 层 · 飞升 ${save.ascensionCount ?? 0} 次）`;

      const doctrineCardsHtml = SECT_DOCTRINE_ORDER.map((id: SectDoctrineId) => {
        const d = SECT_DOCTRINES[id];
        const active = this.draftDoctrine === id;
        return `
          <button class="sect-doctrine-chip ${active ? 'active' : ''}" type="button" data-sect-draft-doctrine="${id}"
                  style="--doc-color:${d.color}">
            <div class="sect-doc-head">
              <span class="sect-doc-title"><span aria-hidden="true">${d.icon}</span>${d.name}</span>
              <span class="sect-doc-tag">${active ? '已选' : d.tag}</span>
            </div>
            <span class="sect-doc-desc">${d.summary}</span>
          </button>
        `;
      }).join('');

      const lawsPreviewHtml = SECT_LAW_ORDER.map((id: SectLawId) => {
        const law = SECT_LAWS[id];
        return `
          <article class="sect-law-card" style="--law-color:${law.color}">
            <div class="sect-law-head">
              <div class="sect-law-title">
                <span class="sect-law-icon" aria-hidden="true">${law.icon}</span>
                <strong>${law.name}</strong>
              </div>
              <span class="sect-law-tag">${law.tag}</span>
            </div>
            <p class="sect-law-desc">${law.desc}</p>
            <div class="sect-law-foot">
              <span class="sect-law-cost mono">需 ${formatNum(law.costDaoYun)} 道韵</span>
              <span class="cave-art-tag">立宗后可悟</span>
            </div>
          </article>
        `;
      }).join('');

      return `
        <section class="sect-found-card">
          <div class="sect-found-head">
            <div class="sect-found-title-wrap">
              <div class="sect-emblem" aria-hidden="true">🏯</div>
              <div>
                <div class="cave-hero-title-row">
                  <h3 class="serif">开宗立派 · 自立仙门</h3>
                  <span class="cave-mult-pill mono">永久保底不随飞升重置</span>
                </div>
                <p class="cave-section-sub">广招五位内门弟子源源不断凝聚宗门道韵，参悟六大解放双手自动化法则！</p>
              </div>
            </div>
            <span class="sect-found-status ${unlocked ? 'ready' : ''}">${statusText}</span>
          </div>

          <div class="sect-name-row">
            <input
              class="sect-name-input"
              type="text"
              maxlength="10"
              value="${escapeHtml(this.draftSectName)}"
              data-sect-name-input
              placeholder="输入宗门名号（默认：${DEFAULT_SECT_NAME}）"
              autocomplete="off"
            />
            <span class="cave-section-sub">选定宗门宗旨（立宗后随时免费切换）</span>
          </div>

          <div class="sect-doctrine-grid">${doctrineCardsHtml}</div>

          <div class="sect-found-actions">
            <p class="sect-doctrine-summary" style="--sect-accent:${selectedDoc.color}">
              已选宗旨 · <strong>${selectedDoc.icon} ${selectedDoc.name}</strong>：${selectedDoc.summary}
            </p>
            <button class="act-btn gold sect-found-cta" type="button" data-cave-act="found-sect" ${!unlocked ? 'disabled' : ''}>
              开宗立派 · 领 ${SECT_FOUND_WELCOME_DAOYUN} 道韵
            </button>
          </div>
        </section>

        <section class="cave-section">
          <div class="cave-section-head">
            <h4 class="serif">六大解放双手 · 道韵自动化法则预告</h4>
            <span class="cave-section-sub">立宗后消耗宗门道韵永久参悟，彻底解放双手爽快挂机</span>
          </div>
          <div class="sect-law-grid">${lawsPreviewHtml}</div>
        </section>
      `;
    }

    const curDoc = SECT_DOCTRINES[sect.doctrine] ?? SECT_DOCTRINES.slack_sect;
    const sectMult = safeDec(engine.stats.sectMult, 0).gt(0)
      ? engine.stats.sectMult
      : getSectPowerMult(sect);
    const daoYunPerMin = safeDec(engine.stats.sectDaoYunPerMin, 0).gt(0)
      ? engine.stats.sectDaoYunPerMin
      : getSectDaoYunPerMin(sect, Math.max(save.maxFloor, save.ascensionBestFloor ?? 0));
    const totalDiscLv = getSectTotalDiscipleLevels(sect);

    const doctrineSwitcherHtml = SECT_DOCTRINE_ORDER.map((id: SectDoctrineId) => {
      const d = SECT_DOCTRINES[id];
      const active = sect.doctrine === id;
      return `
        <button class="sect-doctrine-chip ${active ? 'active' : ''}" type="button" data-sect-doctrine="${id}"
                style="--doc-color:${d.color}">
          <div class="sect-doc-head">
            <span class="sect-doc-title"><span aria-hidden="true">${d.icon}</span>${d.name}</span>
            <span class="sect-doc-tag">${active ? '生效中' : '切换'}</span>
          </div>
          <span class="sect-doc-desc">${d.summary}</span>
        </button>
      `;
    }).join('');

    const bulkBtnsHtml = BULK_OPTIONS.map(
      (opt) => `
        <button class="cave-bulk-btn ${this.sectBulkMode === opt.mode ? 'active' : ''}" type="button" data-cave-sect-bulk="${opt.mode}"
                style="min-height:30px;min-width:36px;padding:5px 10px;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation">
          ${opt.label}
        </button>
      `
    ).join('');

    const anyDiscAffordable = SECT_DISCIPLE_ORDER.some(
      (id) => calcBulkDiscipleUpgrade(sect.disciples[id] ?? 0, daoYun, '1').canAfford
    );

    const discipleCardsHtml = SECT_DISCIPLE_ORDER.map((id: SectDiscipleId) => {
      const def = SECT_DISCIPLES[id];
      const lv = Math.max(0, Math.floor(sect.disciples[id] ?? 0));
      const plan = calcBulkDiscipleUpgrade(lv, daoYun, this.sectBulkMode);
      const countLabel = plan.count > 1 ? ` +${plan.count}` : '';
      return `
        <article class="sect-disciple-card" style="--disc-color:${def.color}">
          <div class="sect-disc-head">
            <span class="sect-disc-icon" aria-hidden="true">${def.icon}</span>
            <div class="sect-disc-titles">
              <div class="sect-disc-name-line">
                <strong>${def.name}</strong>
                <span class="sect-disc-title">${def.title}</span>
              </div>
              <span class="cave-art-tag">${def.desc}</span>
            </div>
            <span class="sect-disc-lv mono">Lv.${lv}</span>
          </div>
          <p class="sect-disc-buff">${def.effectPerLevelText}</p>
          <div class="sect-disc-foot">
            <span class="sect-disc-rate mono">基础道韵 +${formatNum(lv * def.daoYunPerLevel)}/分</span>
            <button class="mini-act-btn ${plan.canAfford ? 'gold' : ''}" type="button"
                    data-sect-disciple="${id}" ${!plan.canAfford || plan.count <= 0 ? 'disabled' : ''}>
              培养${countLabel} · ${formatNum(plan.cost)} 道韵
            </button>
          </div>
        </article>
      `;
    }).join('');

    const lawCardsHtml = SECT_LAW_ORDER.map((id: SectLawId) => {
      const law = SECT_LAWS[id];
      const isUnlocked = sect.laws.includes(id);
      const canAfford = !isUnlocked && daoYun.gte(law.costDaoYun);
      return `
        <article class="sect-law-card ${isUnlocked ? 'unlocked' : canAfford ? 'affordable' : ''}" style="--law-color:${law.color}">
          <div class="sect-law-head">
            <div class="sect-law-title">
              <span class="sect-law-icon" aria-hidden="true">${law.icon}</span>
              <strong>${law.name}</strong>
            </div>
            <span class="sect-law-tag">${isUnlocked ? '已生效' : law.tag}</span>
          </div>
          <p class="sect-law-desc">${law.desc}</p>
          <div class="sect-law-foot">
            <span class="sect-law-cost mono">${isUnlocked ? '永久生效' : `${formatNum(law.costDaoYun)} 道韵`}</span>
            <button class="mini-act-btn ${isUnlocked ? 'primary active' : canAfford ? 'gold' : ''}" type="button"
                    data-sect-law="${id}" ${isUnlocked || !canAfford ? 'disabled' : ''}>
              ${isUnlocked ? '已参悟 ✓' : '参悟法则'}
            </button>
          </div>
        </article>
      `;
    }).join('');

    const sparCd = Math.max(0, engine.runtime.sectSparCd ?? 0);
    const sparBtnHtml =
      sparCd <= 0
        ? `<button type="button" class="btn-sect-spar" data-cave-act="sect-spar">⚔ 宗门演武</button>`
        : `<button type="button" class="btn-sect-spar is-cd" data-cave-act="sect-spar" disabled>演武 ${Math.ceil(sparCd)}s</button>`;
    const lastSparMsg = engine.runtime.lastSectSparMsg;
    const anecdotes = pickSectAnecdotes(save, 2, sectAnecdoteSeed);
    const anecdoteRowsHtml = anecdotes
      .map((line) => `<div class="sect-anecdote-row">${escapeHtml(line)}</div>`)
      .join('');

    return `
      <section class="cave-sect-banner" style="--sect-accent:${curDoc.color}">
        <div class="sect-banner-top">
          <div class="sect-banner-id">
            <div class="sect-emblem" aria-hidden="true">${curDoc.icon}</div>
            <div class="sect-banner-meta">
              <div class="sect-name-row">
                <input
                  class="sect-name-input"
                  type="text"
                  maxlength="10"
                  value="${escapeHtml(sect.name || DEFAULT_SECT_NAME)}"
                  data-sect-name-input
                  placeholder="宗门名号"
                  autocomplete="off"
                />
                <button class="mini-act-btn gold" type="button" data-cave-act="rename-sect">改名</button>
              </div>
              <p class="sect-doctrine-summary">
                <strong>${curDoc.name}</strong> · ${curDoc.summary}（一键免费切换）
              </p>
            </div>
          </div>
          <div class="sect-banner-stats mono">
            <span class="sect-stat-pill daoyun">宗门道韵 ${formatNum(daoYun)}</span>
            <span class="sect-stat-pill rate">+${formatNum(daoYunPerMin)}/分</span>
            <span class="sect-stat-pill array">宗门大阵 ${formatMult(sectMult)}</span>
            ${sparBtnHtml}
          </div>
        </div>
        <div class="sect-doctrine-grid">${doctrineSwitcherHtml}</div>
        <div class="sect-anecdote-feed">
          ${lastSparMsg ? `<div class="sect-spar-msg">⚔ ${escapeHtml(lastSparMsg)}</div>` : ''}
          <div class="sect-anecdote-head">
            <span class="sect-anecdote-title">宗门风闻</span>
            <button type="button" class="btn-sect-anecdote-refresh" data-cave-act="refresh-anecdotes">换一批</button>
          </div>
          <div class="sect-anecdote-list">${anecdoteRowsHtml}</div>
        </div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">内门弟子 <span class="mono cave-slot-counter">总计 ${totalDiscLv} 重</span></h4>
          <div class="sect-section-controls">
            <button class="avg-upg-btn ${anyDiscAffordable ? 'ready' : ''}" type="button" data-cave-act="avg-disciples" ${!anyDiscAffordable ? 'disabled' : ''}>
              一键均培全宗
            </button>
            <div class="cave-bulk-btns">${bulkBtnsHtml}</div>
          </div>
        </div>
        <div class="sect-disciple-grid">${discipleCardsHtml}</div>
      </section>

      <section class="cave-section">
        <div class="cave-section-head">
          <h4 class="serif">解放双手 · 道韵自动化法则 <span class="mono cave-slot-counter">${sect.laws.length} / ${SECT_LAW_ORDER.length}</span></h4>
          <span class="cave-section-sub">消耗宗门道韵永久参悟，全面接管巡山、玉简、副宝与秘库供奉</span>
        </div>
        <div class="sect-law-grid">${lawCardsHtml}</div>
      </section>
    `;
  }
}
