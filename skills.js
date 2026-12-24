// 無属性＆6属性 戦闘スキル＆状態異常マスター (skills.js) - 1回の攻撃で最大1つ発動
const STATUS_EFFECTS = {
  poison:        { id: 'poison',        name: '毒',   isDebuff: true,  dotPct: 0.06, desc: '行動ごとに最大HPの6%ダメージを受ける' },
  deadly_poison: { id: 'deadly_poison', name: '猛毒', isDebuff: true,  dotPct: 0.10, desc: '行動ごとに最大HPの10%ダメージを受ける' },
  burn:          { id: 'burn',          name: '火傷', isDebuff: true,  dotPct: 0.05, atkMul: 0.90, desc: '行動ごとに最大HPの5%ダメージ＋攻撃力が10%低下' },
  bleed:         { id: 'bleed',         name: '出血', isDebuff: true,  dotPct: 0.06, dmgTakenMul: 1.12, desc: '行動ごとに最大HPの6%ダメージ＋受けるダメージが12%増加' },
  paralysis:     { id: 'paralysis',     name: '麻痺', isDebuff: true,  skipChance: 0.35, ctMul: 0.75, desc: '35%の確率で行動不能＋CT速度が25%低下' },
  freeze:        { id: 'freeze',        name: '凍結', isDebuff: true,  skipChance: 1.00, dmgTakenMul: 1.20, breakOnHit: true, desc: '行動不能になるが被ダメージ+20%（攻撃を受けると解除）' },
  stun:          { id: 'stun',          name: '気絶', isDebuff: true,  skipChance: 1.00, resetCt: true, desc: '1行動分スタンしCTゲージがリセットされる' },
  blind:         { id: 'blind',         name: '暗闇', isDebuff: true,  missChance: 0.30, skillRateMul: 0.50, desc: '攻撃ミス率30%＋スキル発動率が半減する' },
  curse:         { id: 'curse',         name: '呪い', isDebuff: true,  healMul: 0.50, defMul: 0.85, desc: '受ける回復量50%減少＋防御力が15%低下' },
  regen:         { id: 'regen',         name: '再生', isDebuff: false, hotPct: 0.08, desc: '行動ごとに最大HPの8%回復する' }
};

function getStatusEffectInfo(statusId) {
  return STATUS_EFFECTS[statusId] || null;
}

const MONSTER_SKILLS = [
  // === 無属性スキル（既存＋物理・特殊・状態異常付与） ===
  { id: 'tackle',           name: '体当たり',       elem: 'none',  type: 'attack', mult: 1.55, rate: 0.30, aoe: false, desc: '無属性の1.55倍単体攻撃' },
  { id: 'double_strike',    name: '二連撃',         elem: 'none',  type: 'attack', mult: 1.85, rate: 0.25, aoe: false, desc: '無属性の1.85倍素早い連撃' },
  { id: 'heavy_blow',       name: '強打',           elem: 'none',  type: 'attack', mult: 2.00, rate: 0.22, aoe: false, desc: '無属性の2.0倍重撃' },
  { id: 'cross_slash',      name: '十字斬り',       elem: 'none',  type: 'attack', mult: 2.15, rate: 0.20, aoe: false, desc: '無属性の2.15倍斬撃' },
  { id: 'howl_slash',       name: '回転なぎ払い',   elem: 'none',  type: 'attack', mult: 1.35, rate: 0.24, aoe: true,  desc: '敵全体に無属性の1.35倍攻撃' },
  { id: 'pierce_thrust',    name: '貫通突き',       elem: 'none',  type: 'attack', mult: 1.75, rate: 0.25, aoe: false, ignoreDef: 0.50, desc: '防御50%を無視する無属性1.75倍単体攻撃' },
  { id: 'wild_flurry',      name: '乱れ斬り',       elem: 'none',  type: 'attack', mult: 2.16, hits: 3, rate: 0.22, aoe: false, desc: '0.72倍の3連続攻撃（合計2.16倍）' },
  { id: 'reckless_charge',  name: '捨て身タックル', elem: 'none',  type: 'attack', mult: 2.55, rate: 0.18, aoe: false, selfRecoil: 0.12, desc: '最大HP12%の反動と引き換えに2.55倍の超高火力攻撃' },
  { id: 'crush_armor',      name: 'アーマーブレイク', elem: 'none', type: 'attack', mult: 1.55, rate: 0.26, aoe: false, debuff: { stat: 'def', val: 0.25, duration: 3 }, desc: '1.55倍攻撃＋3ターン敵の防御力を25%低下させる' },
  { id: 'power_break',      name: 'パワーブレイク', elem: 'none',  type: 'attack', mult: 1.55, rate: 0.26, aoe: false, debuff: { stat: 'atk', val: 0.20, duration: 3 }, desc: '1.55倍攻撃＋3ターン敵の攻撃力を20%低下させる' },
  { id: 'shield_bash',      name: 'シールドバッシュ', elem: 'none', type: 'attack', mult: 1.60, rate: 0.24, aoe: false, status: { id: 'stun', chance: 0.45, duration: 1 }, desc: '1.6倍攻撃＋45%の確率で敵を気絶（スタン）させる' },
  { id: 'bleed_slash',      name: '裂傷斬り',       elem: 'none',  type: 'attack', mult: 1.65, rate: 0.26, aoe: false, status: { id: 'bleed', chance: 0.70, duration: 3 }, desc: '1.65倍攻撃＋70%の確率で3ターン出血状態にする' },
  { id: 'assassinate',      name: '暗殺の一撃',     elem: 'none',  type: 'attack', mult: 2.10, rate: 0.19, aoe: false, critBonus: 0.40, desc: 'クリティカル率+40%の無属性2.1倍単体攻撃' },
  { id: 'execute_strike',   name: '処刑撃',         elem: 'none',  type: 'attack', mult: 1.70, rate: 0.22, aoe: false, lowHpMult: 2.60, desc: '1.7倍攻撃（敵HP40%以下なら2.6倍に威力上昇）' },
  { id: 'whirlwind_slash',  name: '旋風薙ぎ',       elem: 'none',  type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  status: { id: 'bleed', chance: 0.40, duration: 3 }, desc: '敵全体に1.45倍攻撃＋40%の確率で出血を付与' },
  { id: 'sonic_combo',      name: '音速連撃',       elem: 'none',  type: 'attack', mult: 1.60, rate: 0.26, aoe: false, buff: { target: 'self', stat: 'ct', val: 0.20, duration: 2 }, desc: '1.6倍攻撃＋自身のCT速度を2ターン20%上昇' },

  // === 火属性スキル（空に強く、水に弱い） ===
  { id: 'fire_fang',        name: '火炎の牙',       elem: 'fire',  type: 'attack', mult: 1.70, rate: 0.28, aoe: false, desc: '火属性の1.7倍単体攻撃' },
  { id: 'fire_ball',        name: '火球',           elem: 'fire',  type: 'attack', mult: 1.95, rate: 0.24, aoe: false, desc: '火属性の1.95倍魔法攻撃' },
  { id: 'flame_slash',      name: '紅蓮斬り',       elem: 'fire',  type: 'attack', mult: 2.15, rate: 0.21, aoe: false, desc: '火属性の2.15倍斬撃' },
  { id: 'flame_breath',     name: '火炎の息',       elem: 'fire',  type: 'attack', mult: 1.40, rate: 0.24, aoe: true,  desc: '敵全体に火属性の1.4倍ブレス' },
  { id: 'blaze_nova',       name: '業火の渦',       elem: 'fire',  type: 'attack', mult: 1.60, rate: 0.20, aoe: true,  desc: '敵全体に火属性の1.6倍魔法' },
  { id: 'meteor_flame',     name: '紅蓮の流星',     elem: 'fire',  type: 'attack', mult: 2.45, rate: 0.17, aoe: false, desc: '火属性の2.45倍大魔法' },
  { id: 'ember_spark',      name: '火花散らし',     elem: 'fire',  type: 'attack', mult: 1.45, rate: 0.30, aoe: false, status: { id: 'burn', chance: 0.65, duration: 3 }, desc: '火属性1.45倍攻撃＋65%の確率で3ターン火傷を付与' },
  { id: 'burn_claw',        name: '焦熱の爪',       elem: 'fire',  type: 'attack', mult: 1.75, rate: 0.25, aoe: false, status: { id: 'burn', chance: 0.75, duration: 3 }, desc: '火属性1.75倍攻撃＋75%の確率で3ターン火傷を付与' },
  { id: 'magma_crush',      name: '溶岩砕き',       elem: 'fire',  type: 'attack', mult: 1.95, rate: 0.22, aoe: false, debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '火属性1.95倍攻撃＋3ターン敵の防御力を20%低下' },
  { id: 'crimson_burst',    name: '紅蓮爆砕',       elem: 'fire',  type: 'attack', mult: 2.25, rate: 0.19, aoe: false, status: { id: 'burn', chance: 0.60, duration: 3 }, desc: '火属性2.25倍高火力＋60%の確率で火傷を付与' },
  { id: 'inferno_wave',     name: '焦熱の波動',     elem: 'fire',  type: 'attack', mult: 1.50, rate: 0.21, aoe: true,  status: { id: 'burn', chance: 0.55, duration: 3 }, desc: '敵全体に火属性1.5倍攻撃＋55%の確率で火傷を付与' },
  { id: 'hellfire_rain',    name: '獄炎の雨',       elem: 'fire',  type: 'attack', mult: 1.75, rate: 0.17, aoe: true,  debuff: { stat: 'def', val: 0.15, duration: 3 }, desc: '敵全体に火属性1.75倍攻撃＋敵全体の防御力15%低下' },
  { id: 'phoenix_flare',    name: '不死鳥の炎',     elem: 'fire',  type: 'attack', mult: 1.90, rate: 0.18, aoe: false, selfHeal: 0.20, desc: '火属性1.9倍攻撃＋自身のHPを最大HPの20%回復' },

  // === 水属性スキル（火に強く、地に弱い） ===
  { id: 'water_pulse',      name: '水流弾',         elem: 'water', type: 'attack', mult: 1.70, rate: 0.28, aoe: false, desc: '水属性の1.7倍単体攻撃' },
  { id: 'aqua_thrust',      name: '水穿突き',       elem: 'water', type: 'attack', mult: 1.95, rate: 0.24, aoe: false, desc: '水属性の1.95倍突き攻撃' },
  { id: 'trident_wave',     name: '激流槍',         elem: 'water', type: 'attack', mult: 2.15, rate: 0.21, aoe: false, desc: '水属性の2.15倍連突き' },
  { id: 'tidal_wave',       name: '大津波',         elem: 'water', type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  desc: '敵全体に水属性の1.5倍攻撃' },
  { id: 'grand_deluge',     name: '大海嘯',         elem: 'water', type: 'attack', mult: 1.75, rate: 0.18, aoe: true,  desc: '敵全体に水属性の1.75倍大魔法' },
  { id: 'frost_bite',       name: '氷結の牙',       elem: 'water', type: 'attack', mult: 1.65, rate: 0.26, aoe: false, status: { id: 'freeze', chance: 0.40, duration: 1 }, desc: '水属性1.65倍攻撃＋40%の確率で敵を凍結させる' },
  { id: 'icicle_lance',     name: '氷柱槍',         elem: 'water', type: 'attack', mult: 1.95, rate: 0.23, aoe: false, critBonus: 0.25, desc: 'クリティカル率+25%の水属性1.95倍攻撃' },
  { id: 'blizzard_breath',  name: '吹雪の息',       elem: 'water', type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  debuff: { stat: 'ct', val: 0.20, duration: 3 }, desc: '敵全体に水属性1.45倍攻撃＋敵全体のCT速度20%低下' },
  { id: 'absolute_zero',    name: '絶対零度',       elem: 'water', type: 'attack', mult: 1.70, rate: 0.17, aoe: true,  status: { id: 'freeze', chance: 0.35, duration: 1 }, desc: '敵全体に水属性1.7倍攻撃＋35%の確率で凍結を付与' },
  { id: 'hydro_break',      name: '激流砕き',       elem: 'water', type: 'attack', mult: 1.80, rate: 0.24, aoe: false, debuff: { stat: 'atk', val: 0.22, duration: 3 }, desc: '水属性1.8倍攻撃＋3ターン敵の攻撃力を22%低下' },
  { id: 'healing_rain_atk', name: '恵みの水撃',     elem: 'water', type: 'attack', mult: 1.45, rate: 0.24, aoe: false, partyHeal: 0.10, desc: '水属性1.45倍攻撃＋味方全体のHPを10%回復' },

  // === 地属性スキル（水に強く、空に弱い） ===
  { id: 'earth_spike',      name: '岩槍',           elem: 'earth', type: 'attack', mult: 1.70, rate: 0.28, aoe: false, desc: '地属性の1.7倍単体攻撃' },
  { id: 'rock_crush',       name: '岩砕き',         elem: 'earth', type: 'attack', mult: 2.00, rate: 0.24, aoe: false, desc: '地属性の2.0倍重撃' },
  { id: 'earth_quake',      name: '地響き',         elem: 'earth', type: 'attack', mult: 1.55, rate: 0.22, aoe: true,  desc: '敵全体に地属性の1.55倍攻撃' },
  { id: 'sand_blast',       name: '砂塵嵐',         elem: 'earth', type: 'attack', mult: 1.35, rate: 0.24, aoe: true,  status: { id: 'blind', chance: 0.55, duration: 3 }, desc: '敵全体に地属性1.35倍攻撃＋55%の確率で暗闇を付与' },
  { id: 'stone_slam',       name: '岩石落とし',     elem: 'earth', type: 'attack', mult: 1.85, rate: 0.23, aoe: false, status: { id: 'stun', chance: 0.35, duration: 1 }, desc: '地属性1.85倍攻撃＋35%の確率で気絶（スタン）させる' },
  { id: 'gravity_press',    name: '重力圧',         elem: 'earth', type: 'attack', mult: 1.50, rate: 0.21, aoe: true,  debuff: { stat: 'ct', val: 0.25, duration: 3 }, desc: '敵全体に地属性1.5倍攻撃＋敵全体のCT速度25%低下' },
  { id: 'terra_guard_strike', name: '大地の鉄槌',   elem: 'earth', type: 'attack', mult: 1.75, rate: 0.24, aoe: false, buff: { target: 'self', stat: 'def', val: 0.30, duration: 3 }, desc: '地属性1.75倍攻撃＋3ターン自身の防御力を30%上昇' },
  { id: 'tectonic_rift',    name: '地殻変動',       elem: 'earth', type: 'attack', mult: 1.80, rate: 0.17, aoe: true,  debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '敵全体に地属性1.8倍攻撃＋敵全体の防御力20%低下' },

  // === 空属性スキル（地に強く、火に弱い） ===
  { id: 'wind_slash',       name: '風切り',         elem: 'sky',   type: 'attack', mult: 1.65, rate: 0.29, aoe: false, desc: '空属性の1.65倍素早い攻撃' },
  { id: 'gale_arrow',       name: '疾風矢',         elem: 'sky',   type: 'attack', mult: 1.90, rate: 0.25, aoe: false, desc: '空属性の1.9倍射撃' },
  { id: 'aero_cutter',      name: '真空刃',         elem: 'sky',   type: 'attack', mult: 2.10, rate: 0.22, aoe: false, desc: '空属性の2.1倍斬撃' },
  { id: 'sky_dive',         name: '急降下撃',       elem: 'sky',   type: 'attack', mult: 2.30, rate: 0.19, aoe: false, desc: '空属性の2.3倍強襲' },
  { id: 'sky_volley',       name: '矢の雨',         elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に空属性の1.45倍射撃' },
  { id: 'gale_storm',       name: '烈風陣',         elem: 'sky',   type: 'attack', mult: 1.60, rate: 0.20, aoe: true,  desc: '敵全体に空属性の1.6倍魔法' },
  { id: 'tempest_wing',     name: '大旋風',         elem: 'sky',   type: 'attack', mult: 1.80, rate: 0.17, aoe: true,  desc: '敵全体に空属性の1.8倍大魔法' },
  { id: 'thunder_claw',     name: '雷電の爪',       elem: 'sky',   type: 'attack', mult: 1.70, rate: 0.26, aoe: false, status: { id: 'paralysis', chance: 0.50, duration: 2 }, desc: '空属性1.7倍攻撃＋50%の確率で2ターン麻痺を付与' },
  { id: 'spark_chain',      name: '連鎖雷撃',       elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  status: { id: 'paralysis', chance: 0.38, duration: 2 }, desc: '敵全体に空属性1.45倍攻撃＋38%の確率で麻痺を付与' },
  { id: 'lightning_spear',  name: '轟雷の槍',       elem: 'sky',   type: 'attack', mult: 2.35, rate: 0.18, aoe: false, ignoreDef: 0.30, desc: '防御30%を無視する空属性2.35倍雷槍' },
  { id: 'tailwind_strike',  name: '追い風の一閃',   elem: 'sky',   type: 'attack', mult: 1.60, rate: 0.25, aoe: false, buff: { target: 'party', stat: 'ct', val: 0.15, duration: 3 }, desc: '空属性1.6倍攻撃＋味方全体のCT速度を15%上昇' },
  { id: 'gale_blind',       name: '烈風目潰し',     elem: 'sky',   type: 'attack', mult: 1.55, rate: 0.25, aoe: false, status: { id: 'blind', chance: 0.65, duration: 3 }, desc: '空属性1.55倍攻撃＋65%の確率で暗闇を付与' },
  { id: 'heaven_thunder',   name: '天翔雷',         elem: 'sky',   type: 'attack', mult: 1.85, rate: 0.16, aoe: true,  status: { id: 'paralysis', chance: 0.30, duration: 2 }, desc: '敵全体に空属性1.85倍攻撃＋30%の確率で麻痺を付与' },

  // === 闇属性スキル（光に強く、光に弱い） ===
  { id: 'shadow_bite',      name: '影噛み',         elem: 'dark',  type: 'attack', mult: 1.70, rate: 0.28, aoe: false, drain: 0.20, desc: '闇属性の1.7倍攻撃＋与ダメの20%回復' },
  { id: 'shadow_fang',      name: '闇の牙',         elem: 'dark',  type: 'attack', mult: 2.05, rate: 0.23, aoe: false, desc: '闇属性の2.05倍単体攻撃' },
  { id: 'dark_mist',        name: '黒霧',           elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に闇属性の1.45倍攻撃' },
  { id: 'shadow_wave',      name: '闇の波動',       elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.20, aoe: true,  desc: '敵全体に闇属性の1.65倍魔法' },
  { id: 'abyss_orb',        name: '深淵の魔弾',     elem: 'dark',  type: 'attack', mult: 2.40, rate: 0.18, aoe: false, desc: '闇属性の2.4倍大魔法' },
  { id: 'venom_fang',       name: '毒牙',           elem: 'dark',  type: 'attack', mult: 1.55, rate: 0.28, aoe: false, status: { id: 'poison', chance: 0.80, duration: 3 }, desc: '闇属性1.55倍攻撃＋80%の確率で3ターン毒を付与' },
  { id: 'deadly_venom',     name: '猛毒の棘',       elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.22, aoe: false, status: { id: 'deadly_poison', chance: 0.65, duration: 3 }, desc: '闇属性1.65倍攻撃＋65%の確率で3ターン猛毒を付与' },
  { id: 'toxic_cloud',      name: '猛毒の霧',       elem: 'dark',  type: 'attack', mult: 1.35, rate: 0.22, aoe: true,  status: { id: 'poison', chance: 0.65, duration: 3 }, desc: '敵全体に闇属性1.35倍攻撃＋65%の確率で毒を付与' },
  { id: 'blood_drain',      name: '吸血の饗宴',     elem: 'dark',  type: 'attack', mult: 1.85, rate: 0.23, aoe: false, drain: 0.40, desc: '闇属性1.85倍攻撃＋与ダメージの40%を吸収回復' },
  { id: 'soul_harvest',     name: '魂刈り',         elem: 'dark',  type: 'attack', mult: 1.55, rate: 0.19, aoe: true,  drain: 0.25, desc: '敵全体に闇属性1.55倍攻撃＋与ダメージの25%を吸収' },
  { id: 'curse_bolt',       name: '呪詛の魔弾',     elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.24, aoe: false, status: { id: 'curse', chance: 0.70, duration: 3 }, desc: '闇属性1.65倍攻撃＋70%の確率で3ターン呪いを付与' },
  { id: 'nightmare_gaze',   name: '悪夢の視線',     elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.21, aoe: true,  debuff: { stat: 'atk', val: 0.20, duration: 3 }, desc: '敵全体に闇属性1.45倍攻撃＋敵全体の攻撃力20%低下' },
  { id: 'abyssal_doom',     name: '深淵の崩壊',     elem: 'dark',  type: 'attack', mult: 2.15, rate: 0.18, aoe: false, debuff: { stat: 'def', val: 0.25, duration: 3 }, desc: '闇属性2.15倍攻撃＋3ターン敵の防御力を25%低下' },

  // === 光属性スキル（闇に強く、闇に弱い） ===
  { id: 'light_ray',        name: '閃光',           elem: 'light', type: 'attack', mult: 1.70, rate: 0.28, aoe: false, desc: '光属性の1.7倍単体攻撃' },
  { id: 'holy_shield_bash', name: '聖盾撃',         elem: 'light', type: 'attack', mult: 1.95, rate: 0.24, aoe: false, desc: '光属性の1.95倍打撃' },
  { id: 'light_slash',      name: '聖光斬',         elem: 'light', type: 'attack', mult: 2.20, rate: 0.21, aoe: false, desc: '光属性の2.2倍斬撃' },
  { id: 'holy_beam',        name: '聖なる光',       elem: 'light', type: 'attack', mult: 1.55, rate: 0.22, aoe: true,  desc: '敵全体に光属性の1.55倍魔法' },
  { id: 'radiant_burst',    name: '光の裁き',       elem: 'light', type: 'attack', mult: 1.80, rate: 0.18, aoe: true,  desc: '敵全体に光属性の1.8倍大魔法' },
  { id: 'flash_flare',      name: '閃光弾',         elem: 'light', type: 'attack', mult: 1.60, rate: 0.26, aoe: false, status: { id: 'blind', chance: 0.70, duration: 3 }, desc: '光属性1.6倍攻撃＋70%の確率で暗闇を付与' },
  { id: 'sacred_smite',     name: '聖なる鉄槌',     elem: 'light', type: 'attack', mult: 1.95, rate: 0.23, aoe: false, status: { id: 'stun', chance: 0.25, duration: 1 }, desc: '光属性1.95倍攻撃＋25%の確率で気絶（スタン）させる' },
  { id: 'divine_purge',     name: '破邪の光',       elem: 'light', type: 'attack', mult: 1.75, rate: 0.22, aoe: true,  cleanse: true, desc: '敵全体に光属性1.75倍攻撃＋味方全体の状態異常を解除' },
  { id: 'solar_strike',     name: '太陽の一撃',     elem: 'light', type: 'attack', mult: 2.10, rate: 0.20, aoe: false, buff: { target: 'self', stat: 'atk', val: 0.25, duration: 3 }, desc: '光属性2.1倍攻撃＋3ターン自身の攻撃力を25%上昇' },
  { id: 'angelic_ray',      name: '天使の癒光',     elem: 'light', type: 'attack', mult: 1.50, rate: 0.24, aoe: false, partyHeal: 0.12, desc: '光属性1.5倍攻撃＋味方全体のHPを12%回復' },

  // === 回復・浄化・シールドスキル ===
  { id: 'minor_heal',       name: '癒しの光',       elem: 'light', type: 'heal', mult: 0, power: 0.22, rate: 0.25, aoe: false, desc: 'HPが減っている味方1体を最大HPの22%回復する' },
  { id: 'party_heal',       name: '祝福の歌',       elem: 'light', type: 'heal', mult: 0, power: 0.16, rate: 0.22, aoe: true,  desc: '味方全体のHPを最大HPの16%回復する' },
  { id: 'grand_heal',       name: '大聖女の祈り',   elem: 'light', type: 'heal', mult: 0, power: 0.26, rate: 0.17, aoe: true,  cleanse: true, desc: '味方全体を26%回復し、すべての状態異常と弱体を解除' },
  { id: 'regen_breeze',     name: '癒しの風',       elem: 'sky',   type: 'heal', mult: 0, power: 0.10, rate: 0.23, aoe: true,  status: { id: 'regen', chance: 1.0, duration: 3 }, desc: '味方全体を10%回復＋3ターン再生状態（毎行動8%回復）を付与' },
  { id: 'aqua_cure',        name: '清流の浄化',     elem: 'water', type: 'heal', mult: 0, power: 0.18, rate: 0.24, aoe: true,  cleanse: true, desc: '味方全体を18%回復し、状態異常をすべて浄化する' },
  { id: 'holy_barrier',     name: '聖なる障壁',     elem: 'light', type: 'heal', mult: 0, power: 0.08, shield: 0.22, rate: 0.21, aoe: true, desc: '味方全体を8%回復＋最大HP22%分のシールドを付与' },
  { id: 'earth_aegis',      name: '大地の守護壁',   elem: 'earth', type: 'heal', mult: 0, power: 0,    shield: 0.28, rate: 0.22, aoe: true, desc: '味方全体に最大HP28%分の強固なシールドを付与する' },

  // === バフスキル ===
  { id: 'war_cry',          name: '戦いの雄叫び',   elem: 'fire',  type: 'buff', mult: 0, rate: 0.24, aoe: true,  buff: { target: 'party', stat: 'atk', val: 0.25, duration: 3 }, desc: '3ターンの間、味方全体の攻撃力を25%上昇させる' },
  { id: 'iron_formation',   name: '鉄壁の陣',       elem: 'earth', type: 'buff', mult: 0, rate: 0.24, aoe: true,  buff: { target: 'party', stat: 'def', val: 0.30, duration: 3 }, desc: '3ターンの間、味方全体の防御力を30%上昇させる' },
  { id: 'haste_wind',       name: '神速の追い風',   elem: 'sky',   type: 'buff', mult: 0, rate: 0.22, aoe: true,  buff: { target: 'party', stat: 'ct',  val: 0.25, duration: 3 }, desc: '3ターンの間、味方全体のCT速度を25%上昇させる' },
  { id: 'hero_anthem',      name: '英雄の讃歌',     elem: 'light', type: 'buff', mult: 0, rate: 0.18, aoe: true,  buff: { target: 'party', stat: 'all', val: 0.20, duration: 3 }, desc: '3ターンの間、味方全体の攻撃・防御・CT速度を20%上昇' },
  { id: 'berserk_rage',     name: '狂戦士の咆哮',   elem: 'fire',  type: 'buff', mult: 0, rate: 0.22, aoe: false, buff: { target: 'self',  stat: 'atk', val: 0.45, duration: 3 }, debuff: { target: 'self', stat: 'def', val: 0.20, duration: 3 }, desc: '3ターン自身の防御力を20%下げる代わり攻撃力を45%上昇' },
  { id: 'focus_mind',       name: '精神集中',       elem: 'none',  type: 'buff', mult: 0, rate: 0.24, aoe: false, buff: { target: 'self',  stat: 'crit', val: 0.35, duration: 3 }, desc: '3ターンの間、自身のクリティカル率を35%上昇させる' },
  { id: 'mirror_stance',    name: '反射の構え',     elem: 'water', type: 'buff', mult: 0, rate: 0.20, aoe: false, buff: { target: 'self',  stat: 'reflect', val: 0.35, duration: 3 }, desc: '3ターンの間、受けたダメージの35%を相手に跳ね返す' },
  { id: 'dragon_aura',      name: '竜王の覇気',     elem: 'fire',  type: 'buff', mult: 0, rate: 0.18, aoe: true,  buff: { target: 'party', stat: 'atk', val: 0.30, duration: 3 }, buff2: { target: 'party', stat: 'ct', val: 0.15, duration: 3 }, desc: '3ターンの間、味方全体の攻撃力+30%・CT速度+15%' },

  // === デバフ・状態異常特化スキル ===
  { id: 'intimidate_roar',  name: '威圧の咆哮',     elem: 'dark',  type: 'debuff', mult: 0, rate: 0.24, aoe: true, debuff: { stat: 'atk', val: 0.25, duration: 3 }, desc: '3ターンの間、敵全体の攻撃力を25%低下させる' },
  { id: 'melt_armor',       name: '腐食の霧',       elem: 'dark',  type: 'debuff', mult: 0, rate: 0.24, aoe: true, debuff: { stat: 'def', val: 0.30, duration: 3 }, desc: '3ターンの間、敵全体の防御力を30%低下させる' },
  { id: 'mire_trap',        name: '泥沼の罠',       elem: 'earth', type: 'debuff', mult: 0, rate: 0.23, aoe: true, debuff: { stat: 'ct',  val: 0.25, duration: 3 }, desc: '3ターンの間、敵全体のCT速度を25%低下させる' },
  { id: 'weakening_curse',  name: '衰弱の呪印',     elem: 'dark',  type: 'debuff', mult: 0, rate: 0.19, aoe: true, debuff: { stat: 'all', val: 0.20, duration: 3 }, desc: '3ターンの間、敵全体の攻撃・防御・CT速度を20%低下' },
  { id: 'venom_miasma',     name: '瘴気拡散',       elem: 'dark',  type: 'debuff', mult: 0, rate: 0.22, aoe: true, status: { id: 'deadly_poison', chance: 0.75, duration: 3 }, desc: '75%の確率で敵全体に3ターンの猛毒を付与する' },
  { id: 'static_field',     name: '静電気フィールド', elem: 'sky', type: 'debuff', mult: 0, rate: 0.20, aoe: true, status: { id: 'paralysis', chance: 0.60, duration: 2 }, desc: '60%の確率で敵全体に2ターンの麻痺を付与する' },
  { id: 'blinding_flash',   name: '目くらましの閃光', elem: 'light', type: 'debuff', mult: 0, rate: 0.23, aoe: true, status: { id: 'blind', chance: 0.80, duration: 3 }, desc: '80%の確率で敵全体に3ターンの暗闇を付与する' },
  { id: 'shackle_chains',   name: '氷縛の鎖',       elem: 'water', type: 'debuff', mult: 0, rate: 0.20, aoe: true, status: { id: 'freeze', chance: 0.50, duration: 1 }, debuff: { stat: 'ct', val: 0.20, duration: 3 }, desc: '50%の確率で敵全体を凍結させ、CT速度を20%低下させる' }
];

// 初期名を保持しない純粋な上書き方式（固定通し番号 no を付与）
MONSTER_SKILLS.forEach((s, idx) => {
  if (typeof s.no !== 'number') s.no = idx + 1;
});

var skillOverrides = {};

function applySkillOverridesFromJson(raw) {
  if (!raw) return false;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    skillOverrides = parsed;
    let changed = false;
    MONSTER_SKILLS.forEach(s => {
      const nextName = skillOverrides[s.id];
      if (typeof nextName === 'string' && nextName.trim() && s.name !== nextName.trim()) {
        s.name = nextName.trim();
        changed = true;
      }
    });
    return changed;
  } catch (e) {
    return false;
  }
}

function setSkillNameOverride(skillId, newName) {
  const sk = MONSTER_SKILLS.find(s => s.id === skillId);
  const trimmed = String(newName || '').trim();
  if (!sk || !trimmed) return false;
  sk.name = trimmed;
  if (typeof skillOverrides !== 'object' || !skillOverrides) skillOverrides = {};
  skillOverrides[skillId] = trimmed;
  return true;
}

function getSkillOverridesJson() {
  return JSON.stringify(skillOverrides && typeof skillOverrides === 'object' ? skillOverrides : {});
}

function getSkillById(skillId) {
  return MONSTER_SKILLS.find(s => s.id === skillId) || MONSTER_SKILLS[0];
}

function getSkillsByType(type) {
  if (!type) return MONSTER_SKILLS;
  return MONSTER_SKILLS.filter(s => (s.type || 'attack') === type);
}

function getSpeciesInnateSkillId(speciesName) {
  const sp = typeof getSpeciesData === 'function' ? getSpeciesData(speciesName) : null;
  if (sp && sp.innateSkill) return sp.innateSkill;
  return 'tackle';
}

// 攻撃1回につき最大1つまでスキル発動（複数当選時はランダムに1つ選択）
function rollOneBattleSkill(skillIds, bonusRate = 0) {
  const ids = Array.isArray(skillIds) && skillIds.length > 0 ? skillIds : ['tackle'];
  const triggered = [];
  for (let i = 0; i < ids.length; i++) {
    const sk = getSkillById(ids[i]);
    if (sk && Math.random() < Math.min(0.75, (Number(sk.rate) || 0.25) + bonusRate)) {
      triggered.push(sk);
    }
  }
  if (triggered.length === 0) return null;
  if (triggered.length === 1) return triggered[0];
  return triggered[Math.floor(Math.random() * triggered.length)];
}
