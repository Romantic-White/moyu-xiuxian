import { formatNum } from '../ui/format';
import { getSecretRealmTheme, levelScale, PETS, SKILLS } from './data';
import { generateEquipment, getSalvageValue } from './loot';
import { computePlayerStats } from './stats';
import type {
  ActiveSkillId,
  ComputedStats,
  EnemyState,
  EquipmentItem,
  OfflineReport,
  RarityId,
  RuntimeState,
  SaveData,
  SkillId,
  VisualEvent,
} from './types';

const BOSS_TIME_LIMIT = 45;
const RECOVER_DURATION = 2.8;
let enemyUid = 1;

function createSingleEnemy(
  floor: number,
  isBoss: boolean,
  slotIndex: number,
  isEscort = false
): EnemyState {
  const theme = getSecretRealmTheme(floor);
  const scale = levelScale(floor);
  const realmTierBump = 1 + Math.floor((floor - 1) / 10) * 0.14;
  const rewardScale = Math.pow(Math.max(1, floor), 1.38) * (1 + floor * 0.01);

  if (isBoss) {
    const tpl = theme.bosses[(floor - 1) % theme.bosses.length];
    const maxHp = Math.round(780 * scale * realmTierBump);
    return {
      id: enemyUid++,
      slotIndex,
      name: tpl.name,
      title: `${theme.name} · ${tpl.title}`,
      isBoss: true,
      level: floor + 2,
      maxHp,
      hp: maxHp,
      atk: Math.round(24 * scale * realmTierBump),
      def: Math.round(22 * scale * realmTierBump),
      atkInterval: 1.75,
      atkTimer: 1.15,
      qiReward: Math.round(24 * rewardScale),
      stoneReward: Math.round(20 * rewardScale),
      herbReward: Math.max(2, Math.round(2 + Math.sqrt(floor) * 0.6)),
      color: tpl.color,
      shape: tpl.shape,
      spriteId: tpl.spriteId,
      debuffVulnTimer: 0,
      freezeTimer: 0,
    };
  }

  const tpl = theme.mobs[Math.floor(Math.random() * theme.mobs.length)];
  const escortMult = isEscort ? 0.72 : 1.0;
  const maxHp = Math.round(145 * scale * realmTierBump * escortMult * (0.9 + Math.random() * 0.2));
  return {
    id: enemyUid++,
    slotIndex,
    name: isEscort ? `${tpl.name}·护法` : tpl.name,
    title: `${theme.name} · 第${floor}层`,
    isBoss: false,
    level: floor,
    maxHp,
    hp: maxHp,
    atk: Math.round(11 * scale * realmTierBump * (isEscort ? 0.8 : 1.0)),
    def: Math.round(13 * scale * realmTierBump * escortMult),
    atkInterval: 1.9 + slotIndex * 0.22,
    atkTimer: 0.95 + slotIndex * 0.55,
    qiReward: Math.max(3, Math.round(4.5 * rewardScale * escortMult)),
    stoneReward: Math.max(2, Math.round(3.6 * rewardScale * escortMult)),
    herbReward: 1,
    color: tpl.color,
    shape: tpl.shape,
    spriteId: tpl.spriteId,
    debuffVulnTimer: 0,
    freezeTimer: 0,
  };
}

export function spawnWave(floor: number, isBossWave: boolean): EnemyState[] {
  if (isBossWave) {
    return [
      createSingleEnemy(floor, true, 0, false),
      createSingleEnemy(floor, false, 1, true),
      createSingleEnemy(floor, false, 2, true),
    ];
  }
  const minCount = floor >= 4 ? 3 : 2;
  const maxCount = floor >= 5 ? 4 : floor >= 2 ? 3 : 2;
  const count = minCount + Math.floor(Math.random() * (maxCount - minCount + 1));
  const pack: EnemyState[] = [];
  for (let i = 0; i < count; i += 1) {
    pack.push(createSingleEnemy(floor, false, i, false));
  }
  return pack;
}

export function getPrimaryEnemy(enemies: EnemyState[]): EnemyState | null {
  for (const e of enemies) {
    if (e.hp > 0) return e;
  }
  return null;
}

export function getAliveEnemies(enemies: EnemyState[]): EnemyState[] {
  return enemies.filter((e) => e.hp > 0);
}

/** 万层适配的比率护甲公式：K 随攻击者等级多项式缩放 */
export function calculateDamage(
  rawAtk: number,
  targetDef: number,
  attackerLevel: number,
  critChance: number,
  critMult: number,
  vulnBonus = 0,
  penetration = 0
): { damage: number; isCrit: boolean } {
  const k = 100 * levelScale(Math.max(1, attackerLevel));
  const effectiveDef = Math.max(0, targetDef * (1 - Math.max(0, Math.min(0.85, penetration))));
  const mitigation = k / (k + effectiveDef);
  const variance = 0.92 + Math.random() * 0.16;
  const isCrit = Math.random() < critChance;
  const critFactor = isCrit ? critMult : 1;
  const damage = Math.max(1, Math.round(rawAtk * mitigation * variance * critFactor * (1 + vulnBonus)));
  return { damage, isCrit };
}

export interface TickCallbacks {
  onVisual: (event: VisualEvent) => void;
  onLog: (text: string, tone: 'normal' | 'crit' | 'loot' | 'realm' | 'boss' | 'system') => void;
  onItemDrop: (item: EquipmentItem, salvaged: boolean, stones: number) => void;
}

export function addItemToBagOrSalvage(
  save: SaveData,
  item: EquipmentItem
): { salvaged: boolean; stones: number } {
  if (save.autoSalvageRarity >= 0 && item.rarity <= save.autoSalvageRarity && !item.locked) {
    const stones = getSalvageValue(item);
    save.stones += stones;
    return { salvaged: true, stones };
  }

  if (save.bag.length >= save.bagCapacity) {
    let worstIdx = -1;
    let worstScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < save.bag.length; i += 1) {
      const it = save.bag[i];
      if (!it.locked && it.power < worstScore) {
        worstScore = it.power;
        worstIdx = i;
      }
    }
    if (worstIdx >= 0) {
      const removed = save.bag.splice(worstIdx, 1)[0];
      save.stones += getSalvageValue(removed);
    } else {
      const stones = getSalvageValue(item);
      save.stones += stones;
      return { salvaged: true, stones };
    }
  }

  save.bag.unshift(item);
  return { salvaged: false, stones: 0 };
}

function handleSingleEnemyKill(
  enemy: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const qiGain = Math.max(1, Math.round(enemy.qiReward * stats.qiGainMult));
  const stoneGain = Math.max(1, Math.round(enemy.stoneReward * stats.stoneGainMult));
  const herbGain = enemy.isBoss
    ? Math.max(2, Math.round(enemy.herbReward * (1 + stats.dropLuck * 0.12)))
    : Math.random() < 0.18
      ? 1
      : 0;

  save.qi += qiGain;
  save.stones += stoneGain;
  save.herbs += herbGain;
  save.totalKills += 1;

  cb.onVisual({
    type: 'enemy_death',
    targetSlot: enemy.slotIndex,
    label: herbGain > 0 ? `+${formatNum(qiGain)}修为 +${formatNum(herbGain)}灵草` : `+${formatNum(qiGain)}修为`,
  });

  const dropChance = enemy.isBoss ? 1.0 : Math.min(0.42, 0.22 + stats.dropLuck * 0.08);
  if (Math.random() < dropChance) {
    const minRarity: RarityId = enemy.isBoss ? 1 : 0;
    const item = generateEquipment(save, save.floor, stats.dropLuck, {
      minRarity,
      isBossOrForge: enemy.isBoss,
    });
    const res = addItemToBagOrSalvage(save, item);
    cb.onVisual({
      type: 'loot_drop',
      targetSlot: enemy.slotIndex,
      rarity: item.rarity,
      label: item.name,
    });
    cb.onItemDrop(item, res.salvaged, res.stones);
  }

  if (enemy.isBoss) {
    save.totalBossKills += 1;
    cb.onLog(`斩杀【${enemy.name}】 +${formatNum(qiGain)}修为 +${formatNum(stoneGain)}灵石 +${formatNum(herbGain)}灵草`, 'boss');
  }

  const remaining = getAliveEnemies(runtime.enemies);
  if (remaining.length === 0) {
    handleWaveCleared(save, runtime, stats, cb);
  }
}

function handleWaveCleared(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const wasBossWave = runtime.enemies.some((e) => e.isBoss);
  if (wasBossWave) {
    if (save.floor >= save.maxFloor) {
      save.maxFloor = save.floor + 1;
    }
    if (save.autoAdvance) {
      save.floor += 1;
      save.wave = 1;
      cb.onLog(`踏入第 ${save.floor} 层`, 'realm');
    } else {
      save.wave = 1;
    }
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.4));
    runtime.enemies = spawnWave(save.floor, false);
    runtime.bossTimer = BOSS_TIME_LIMIT;
  } else {
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.12));
    if (save.wave < 4) {
      save.wave += 1;
      runtime.enemies = spawnWave(save.floor, false);
    } else if (save.autoAdvance) {
      save.wave = 5;
      runtime.enemies = spawnWave(save.floor, true);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      const boss = runtime.enemies[0];
      cb.onLog(`第 ${save.floor} 层妖王【${boss.name}】现身`, 'boss');
    } else {
      save.wave = 1;
      runtime.enemies = spawnWave(save.floor, false);
    }
  }
}

function hitEnemy(
  target: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  damage: number,
  isCrit: boolean,
  visualType: VisualEvent['type'],
  label: string | undefined,
  color: string | undefined,
  cb: TickCallbacks
): void {
  if (target.hp <= 0) return;
  target.hp = Math.max(0, target.hp - damage);
  runtime.dpsWindowDamage += damage;

  if (stats.lifesteal > 0) {
    const heal = Math.max(1, Math.round(damage * stats.lifesteal));
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + heal);
  }

  cb.onVisual({
    type: visualType,
    targetSlot: target.slotIndex,
    value: damage,
    isCrit,
    label,
    color,
  });

  if (target.hp <= 0) {
    handleSingleEnemyKill(target, save, runtime, stats, cb);
  }
}

export function tryCastSkill(
  skillId: ActiveSkillId,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): boolean {
  const def = SKILLS[skillId];
  const level = save.skills[skillId] ?? 0;
  if (def.kind !== 'active' || level <= 0 || runtime.recoveringTimer > 0) return false;
  if (!save.equippedSkills.includes(skillId)) return false;
  if (runtime.skillCooldowns[skillId] > 0) return false;

  const alive = getAliveEnemies(runtime.enemies);
  if (alive.length === 0) return false;

  runtime.skillCooldowns[skillId] = Number((def.cooldown * (1 - stats.cdReduce)).toFixed(2));

  if (skillId === 'sword_slash') {
    const mult = (1.65 + level * 0.18) * stats.skillPowerMult;
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_sword', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      const ratio = idx === 0 ? 1.0 : 0.55;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        stats.atk * mult * ratio,
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.12),
        stats.critMult,
        vuln,
        stats.penetration
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `青莲剑诀 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#6df2cb',
        cb
      );
    });
    return true;
  }

  if (skillId === 'sky_thunder') {
    const mult = (1.8 + level * 0.22) * stats.skillPowerMult;
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_thunder', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      enemy.debuffVulnTimer = 5.0;
      const hit = calculateDamage(
        stats.atk * mult,
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        0.3,
        Math.min(0.85, stats.penetration + 0.25)
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `九霄引雷 ${formatNum(hit.damage)}` : `雷链 ${formatNum(hit.damage)}`,
        '#8fd0ff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'lotus_guard') {
    const healAmt = Math.round(stats.maxHp * (0.15 + level * 0.014));
    const shieldAmt = Math.round(stats.maxHp * (0.18 + level * 0.016));
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + healAmt);
    runtime.playerShield = Math.min(stats.maxHp * 0.75, runtime.playerShield + shieldAmt);
    cb.onVisual({ type: 'skill_lotus', value: healAmt, label: `回血+${formatNum(healAmt)}` });
    return true;
  }

  if (skillId === 'flame_ring') {
    const mult = (1.45 + level * 0.18) * stats.skillPowerMult;
    cb.onVisual({ type: 'skill_flame', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        stats.atk * mult,
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        vuln,
        stats.penetration
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `红莲业火 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ff8552',
        cb
      );
    });
    return true;
  }

  if (skillId === 'myriad_swords') {
    const mult = (2.35 + level * 0.28) * stats.skillPowerMult;
    cb.onVisual({ type: 'skill_myriad', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        stats.atk * mult,
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.1),
        stats.critMult,
        vuln,
        Math.min(0.85, stats.penetration + 0.15)
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `万剑归宗 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ffd26b',
        cb
      );
    });
    return true;
  }

  if (skillId === 'blood_blade') {
    const target = alive[0];
    const mult = (3.1 + level * 0.36) * stats.skillPowerMult;
    const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
    const hit = calculateDamage(
      stats.atk * mult,
      target.def,
      save.playerLevel,
      Math.min(0.95, stats.critChance + 0.08),
      stats.critMult,
      vuln,
      stats.penetration
    );
    const vampHeal = Math.max(1, Math.round(hit.damage * 0.45));
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + vampHeal);
    cb.onVisual({
      type: 'skill_blood',
      targetSlot: target.slotIndex,
      value: vampHeal,
      label: `嗜血 ${formatNum(hit.damage)}`,
    });
    hitEnemy(target, save, runtime, stats, hit.damage, hit.isCrit, 'damage_pop', undefined, '#ff7a8a', cb);
    return true;
  }

  if (skillId === 'frost_bind') {
    const mult = (1.7 + level * 0.22) * stats.skillPowerMult;
    cb.onVisual({ type: 'skill_frost', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      enemy.freezeTimer = 1.8;
      enemy.atkTimer += 1.8;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        stats.atk * mult,
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        vuln,
        stats.penetration
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `玄冰镇狱 ${formatNum(hit.damage)}` : `冰封 ${formatNum(hit.damage)}`,
        '#78dcff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'star_fall') {
    const mult = (3.2 + level * 0.38) * stats.skillPowerMult;
    cb.onVisual({ type: 'skill_star', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        stats.atk * mult,
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.1),
        stats.critMult,
        vuln,
        Math.min(0.9, stats.penetration + 0.5)
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `太虚星陨 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#d1adff',
        cb
      );
    });
    return true;
  }

  return false;
}

export function stepCombat(
  dt: number,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (runtime.recoveringTimer > 0) {
    runtime.recoveringTimer = Math.max(0, runtime.recoveringTimer - dt);
    if (runtime.recoveringTimer <= 0) {
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = 0;
      save.wave = 1;
      runtime.enemies = spawnWave(save.floor, false);
      cb.onVisual({ type: 'player_recover', label: '调息圆满' });
    }
    return;
  }

  for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
    if (runtime.skillCooldowns[key] > 0) {
      runtime.skillCooldowns[key] = Math.max(0, runtime.skillCooldowns[key] - dt);
    }
  }

  const aliveList = getAliveEnemies(runtime.enemies);
  if (aliveList.length === 0) {
    runtime.enemies = spawnWave(save.floor, save.wave === 5);
    return;
  }

  for (const e of aliveList) {
    if (e.debuffVulnTimer > 0) e.debuffVulnTimer = Math.max(0, e.debuffVulnTimer - dt);
    if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
  }

  const hasBoss = aliveList.some((e) => e.isBoss);
  if (hasBoss) {
    runtime.bossTimer -= dt;
    if (runtime.bossTimer <= 0) {
      cb.onLog(`超时未斩妖王，退回本层挂机`, 'system');
      save.autoAdvance = false;
      save.wave = 1;
      runtime.playerHp = stats.maxHp;
      runtime.enemies = spawnWave(save.floor, false);
      return;
    }
  }

  // 自动释放已装配的主动神通
  for (const skId of save.equippedSkills) {
    if (skId === 'lotus_guard' && runtime.playerHp >= stats.maxHp * 0.75) {
      continue;
    }
    tryCastSkill(skId, save, runtime, stats, cb);
  }

  // 玩家普攻 + 连击
  runtime.playerAtkTimer -= dt;
  const primary = getPrimaryEnemy(runtime.enemies);
  if (runtime.playerAtkTimer <= 0 && primary) {
    runtime.playerAtkTimer = 1 / stats.atkSpeed;
    const vuln = primary.debuffVulnTimer > 0 ? 0.3 : 0;
    const hit = calculateDamage(
      stats.atk,
      primary.def,
      save.playerLevel,
      stats.critChance,
      stats.critMult,
      vuln,
      stats.penetration
    );
    hitEnemy(primary, save, runtime, stats, hit.damage, hit.isCrit, 'player_slash', undefined, undefined, cb);

    const comboTarget = getPrimaryEnemy(runtime.enemies);
    if (comboTarget && Math.random() < stats.comboChance) {
      const cVuln = comboTarget.debuffVulnTimer > 0 ? 0.3 : 0;
      const comboHit = calculateDamage(
        stats.atk * 0.72,
        comboTarget.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        cVuln,
        stats.penetration
      );
      hitEnemy(
        comboTarget,
        save,
        runtime,
        stats,
        comboHit.damage,
        comboHit.isCrit,
        'player_combo',
        `连击 ${formatNum(comboHit.damage)}`,
        undefined,
        cb
      );
    }
  }

  // 出战灵兽协战
  if (save.activePet && (save.pets[save.activePet] ?? 0) > 0) {
    const petTargets = getAliveEnemies(runtime.enemies);
    if (petTargets.length > 0) {
      const petMeta = PETS[save.activePet];
      const petLv = save.pets[save.activePet];
      runtime.petAtkTimer -= dt;
      if (runtime.petAtkTimer <= 0) {
        runtime.petAtkTimer = petMeta.attackInterval;
        const chosen = petTargets.slice(0, petMeta.aoeTargets);
        if (save.activePet === 'turtle') {
          const heal = Math.round(stats.maxHp * 0.05);
          runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + heal);
        }
        chosen.forEach((t, idx) => {
          const vuln = t.debuffVulnTimer > 0 ? 0.3 : 0;
          const petRaw = stats.atk * petMeta.attackMult(petLv) * stats.petPowerMult;
          const petHit = calculateDamage(
            petRaw,
            t.def,
            save.playerLevel,
            stats.critChance * 0.85,
            stats.critMult,
            vuln,
            stats.penetration
          );
          hitEnemy(
            t,
            save,
            runtime,
            stats,
            petHit.damage,
            petHit.isCrit,
            'pet_attack',
            idx === 0 ? `${petMeta.skillLabel} ${formatNum(petHit.damage)}` : formatNum(petHit.damage),
            petMeta.color,
            cb
          );
        });
      }
    }
  }

  // 1vN 多怪轮番进攻
  for (const enemy of getAliveEnemies(runtime.enemies)) {
    enemy.atkTimer -= dt;
    if (enemy.atkTimer <= 0) {
      enemy.atkTimer = enemy.atkInterval;
      if (Math.random() < stats.dodgeChance) {
        cb.onVisual({ type: 'player_dodge', targetSlot: enemy.slotIndex, label: '闪避' });
        continue;
      }

      const hit = calculateDamage(
        enemy.atk,
        stats.def,
        enemy.level,
        enemy.isBoss ? 0.1 : 0.04,
        1.45
      );
      let remaining = Math.max(1, Math.round(hit.damage * (1 - stats.dmgReduce)));
      if (runtime.playerShield > 0) {
        const absorbed = Math.min(runtime.playerShield, remaining);
        runtime.playerShield -= absorbed;
        remaining -= absorbed;
      }
      if (remaining > 0) {
        runtime.playerHp = Math.max(0, runtime.playerHp - remaining);
      }
      cb.onVisual({ type: 'enemy_hit', targetSlot: enemy.slotIndex, value: remaining, isCrit: hit.isCrit });

      if (runtime.playerHp <= 0) {
        runtime.recoveringTimer = RECOVER_DURATION;
        if (runtime.enemies.some((e) => e.isBoss)) {
          save.autoAdvance = false;
          cb.onLog(`不敌妖王，暂停冲层调息`, 'system');
        } else {
          if (save.floor > 1) {
            save.floor -= 1;
            save.autoAdvance = false;
          }
          cb.onLog(`气血耗尽，退守第 ${save.floor} 层`, 'system');
        }
        return;
      }
    }
  }
}

const MAX_OFFLINE_SEC = 24 * 3600;
const MIN_OFFLINE_POPUP_SEC = 30;
let offlineReportSeq = 1;

export function computeAndApplyOfflineProgress(
  save: SaveData,
  explicitElapsedSec?: number
): OfflineReport | null {
  const now = Date.now();
  const rawElapsedSec =
    explicitElapsedSec !== undefined
      ? Math.max(0, Math.floor(explicitElapsedSec))
      : Math.floor((now - save.lastSavedAt) / 1000);
  if (rawElapsedSec < MIN_OFFLINE_POPUP_SEC) return null;

  const capped = rawElapsedSec > MAX_OFFLINE_SEC;
  const elapsedSec = Math.min(rawElapsedSec, MAX_OFFLINE_SEC);
  const levelBefore = save.playerLevel;
  const stats = computePlayerStats(save);
  const sampleMob = createSingleEnemy(save.floor, false, 0, false);

  const avgCrit = 1 + stats.critChance * (stats.critMult - 1);
  const comboBoost = 1 + stats.comboChance * 0.75;
  const k = 100 * levelScale(Math.max(1, save.playerLevel));
  const mitigation = k / (k + sampleMob.def * (1 - stats.penetration));
  const estDps = Math.max(4, stats.atk * stats.atkSpeed * avgCrit * comboBoost * mitigation * 1.25);
  const secPerKill = Math.max(1.8, sampleMob.maxHp / estDps + 0.6);
  const kills = Math.max(1, Math.floor((elapsedSec / secPerKill) * 0.82));

  const qiGained = Math.round(kills * sampleMob.qiReward * stats.qiGainMult);
  const stonesGained = Math.round(kills * sampleMob.stoneReward * stats.stoneGainMult);
  const herbsGained = Math.max(0, Math.floor(kills * 0.16));

  save.qi += qiGained;
  save.stones += stonesGained;
  save.herbs += herbsGained;
  save.totalKills += kills;

  const totalDrops = Math.min(24, Math.max(1, Math.floor(kills * 0.2)));
  const itemsKept: EquipmentItem[] = [];
  let itemsSalvaged = 0;
  let salvageStones = 0;

  for (let i = 0; i < totalDrops; i += 1) {
    const item = generateEquipment(save, save.floor, stats.dropLuck, {
      isBossOrForge: i === 0 && elapsedSec >= 600,
    });
    const res = addItemToBagOrSalvage(save, item);
    if (res.salvaged) {
      itemsSalvaged += 1;
      salvageStones += res.stones;
    } else {
      itemsKept.push(item);
    }
  }

  // 入囊法宝按稀有度降序、战力降序排列，方便弹窗展示最亮眼收获
  itemsKept.sort((a, b) => (b.rarity !== a.rarity ? b.rarity - a.rarity : b.power - a.power));

  save.lastSavedAt = now;
  return {
    id: offlineReportSeq++,
    rawElapsedSec,
    elapsedSec,
    capped,
    floor: save.floor,
    levelBefore,
    levelAfter: save.playerLevel,
    kills,
    qiGained,
    stonesGained,
    herbsGained,
    itemsKept,
    itemsSalvaged,
    salvageStones,
  };
}
