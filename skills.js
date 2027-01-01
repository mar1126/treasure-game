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
  // === ステージ1: 街周辺 (1-10) ===
  { id: 'tackle',           name: '水滴ショット',     elem: 'water', type: 'attack', mult: 1.75, rate: 0.25, aoe: false, desc: '水属性の1.75倍単体攻撃' },
  { id: 'double_strike',    name: '羽ばたき連撃',     elem: 'sky',   type: 'attack', mult: 1.80, rate: 0.25, aoe: false, desc: '空属性の1.80倍素早い連撃' },
  { id: 'heavy_blow',       name: '根っこ打ち',       elem: 'earth', type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'blind', chance: 0.45, duration: 2 }, desc: '地属性1.65倍攻撃＋45%の確率で暗闇を付与' },
  { id: 'cross_slash',      name: '大地噛み',         elem: 'earth', type: 'attack', mult: 1.85, rate: 0.24, aoe: false, desc: '地属性の1.85倍単体攻撃' },
  { id: 'howl_slash',       name: '石投げ乱舞',       elem: 'earth', type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に地属性の1.45倍攻撃' },
  { id: 'pierce_thrust',    name: '火花突き',         elem: 'fire',  type: 'attack', mult: 1.70, rate: 0.25, aoe: false, ignoreDef: 0.30, desc: '防御30%を無視する火属性1.70倍単体攻撃' },
  { id: 'wild_flurry',      name: '閃光乱舞',         elem: 'light', type: 'attack', mult: 1.95, hits: 3, rate: 0.22, aoe: false, desc: '光属性0.65倍の3連続攻撃（合計1.95倍）' },
  { id: 'reckless_charge',  name: '牙突撃',           elem: 'dark',  type: 'attack', mult: 2.05, rate: 0.22, aoe: false, selfRecoil: 0.08, desc: '最大HP8%の反動と引き換えに闇属性2.05倍攻撃' },
  { id: 'crush_armor',      name: '毒針貫通',         elem: 'sky',   type: 'attack', mult: 1.60, rate: 0.25, aoe: false, debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '空属性1.60倍攻撃＋3ターン敵の防御力を20%低下' },
  { id: 'power_break',      name: '火炎棍棒',         elem: 'fire',  type: 'attack', mult: 1.60, rate: 0.25, aoe: false, debuff: { stat: 'atk', val: 0.20, duration: 3 }, desc: '火属性1.60倍攻撃＋3ターン敵の攻撃力を20%低下' },

  // === ステージ2: 深緑の森 (11-20) ===
  { id: 'shield_bash',      name: '胞子打ち',         elem: 'dark',  type: 'attack', mult: 1.60, rate: 0.25, aoe: false, status: { id: 'poison', chance: 0.55, duration: 3 }, desc: '闇属性1.60倍攻撃＋55%の確率で毒を付与' },
  { id: 'bleed_slash',      name: 'かまいたち',       elem: 'sky',   type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'bleed', chance: 0.60, duration: 3 }, desc: '空属性1.65倍攻撃＋60%の確率で出血を付与' },
  { id: 'assassinate',      name: '水刃の急襲',       elem: 'water', type: 'attack', mult: 1.85, rate: 0.22, aoe: false, critBonus: 0.30, desc: 'クリティカル率+30%の水属性1.85倍攻撃' },
  { id: 'execute_strike',   name: '妖精の裁き',       elem: 'light', type: 'attack', mult: 1.70, rate: 0.23, aoe: false, lowHpMult: 2.20, desc: '光属性1.70倍攻撃（敵HP40%以下で2.20倍）' },
  { id: 'whirlwind_slash',  name: '疾風鎌斬り',       elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  status: { id: 'bleed', chance: 0.35, duration: 3 }, desc: '敵全体に空属性1.45倍攻撃＋35%で出血付与' },
  { id: 'sonic_combo',      name: '爆炎連撃',         elem: 'fire',  type: 'attack', mult: 1.65, rate: 0.25, aoe: false, buff: { target: 'self', stat: 'ct', val: 0.20, duration: 2 }, desc: '火属性1.65倍攻撃＋自身のCT速度を2ターン20%上昇' },
  { id: 'fire_fang',        name: '闇の噛みつき',     elem: 'dark',  type: 'attack', mult: 1.75, rate: 0.25, aoe: false, drain: 0.15, desc: '闇属性1.75倍攻撃＋与ダメージの15%を回復' },
  { id: 'fire_ball',        name: '大樹の叩きつけ',   elem: 'earth', type: 'attack', mult: 1.75, rate: 0.24, aoe: false, buff: { target: 'self', stat: 'def', val: 0.25, duration: 3 }, desc: '地属性1.75倍攻撃＋自身の防御力を3ターン25%上昇' },
  { id: 'flame_slash',      name: '月下の爪斬',       elem: 'dark',  type: 'attack', mult: 1.90, rate: 0.23, aoe: false, desc: '闇属性の1.90倍斬撃' },
  { id: 'flame_breath',     name: '剛熊の地割り',     elem: 'earth', type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に地属性の1.45倍重撃' },

  // === ステージ3: 古代遺跡 (21-30) ===
  { id: 'blaze_nova',       name: '骨刃の旋風',       elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に闇属性の1.45倍攻撃' },
  { id: 'meteor_flame',     name: '巨岩砕き',         elem: 'earth', type: 'attack', mult: 1.95, rate: 0.22, aoe: false, desc: '地属性の1.95倍重撃' },
  { id: 'ember_spark',      name: '石像の急降下',     elem: 'earth', type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'stun', chance: 0.30, duration: 1 }, desc: '地属性1.65倍攻撃＋30%の確率で気絶させる' },
  { id: 'burn_claw',        name: '呪いの冷爪',       elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'curse', chance: 0.55, duration: 3 }, desc: '闇属性1.65倍攻撃＋55%の確率で呪いを付与' },
  { id: 'magma_crush',      name: '貪欲な噛みつき',   elem: 'dark',  type: 'attack', mult: 1.70, rate: 0.24, aoe: false, debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '闇属性1.70倍攻撃＋3ターン敵の防御力を20%低下' },
  { id: 'crimson_burst',    name: '鉄甲の重撃',       elem: 'earth', type: 'attack', mult: 1.85, rate: 0.23, aoe: false, buff: { target: 'self', stat: 'def', val: 0.20, duration: 3 }, desc: '地属性1.85倍攻撃＋3ターン自身の防御力を20%上昇' },
  { id: 'inferno_wave',     name: '劇毒の尾撃',       elem: 'dark',  type: 'attack', mult: 1.40, rate: 0.23, aoe: true,  status: { id: 'poison', chance: 0.50, duration: 3 }, desc: '敵全体に闇属性1.40倍攻撃＋50%の確率で毒を付与' },
  { id: 'hellfire_rain',    name: '蒼穹の翼嵐',       elem: 'sky',   type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  debuff: { stat: 'def', val: 0.15, duration: 3 }, desc: '敵全体に空属性1.50倍攻撃＋敵全体の防御力15%低下' },
  { id: 'phoenix_flare',    name: '邪眼の光線',       elem: 'dark',  type: 'attack', mult: 1.75, rate: 0.22, aoe: false, selfHeal: 0.15, desc: '闇属性1.75倍攻撃＋自身のHPを15%回復' },
  { id: 'water_pulse',      name: '聖光砲',           elem: 'light', type: 'attack', mult: 1.80, rate: 0.24, aoe: false, desc: '光属性の1.80倍単体攻撃' },

  // === ステージ4: 灼熱の火山 (31-40) ===
  { id: 'aqua_thrust',      name: '熔解弾',           elem: 'fire',  type: 'attack', mult: 1.75, rate: 0.25, aoe: false, desc: '火属性の1.75倍単体攻撃' },
  { id: 'trident_wave',     name: '炎翼突撃',         elem: 'fire',  type: 'attack', mult: 1.85, rate: 0.24, aoe: false, desc: '火属性の1.85倍単体攻撃' },
  { id: 'tidal_wave',       name: '火炎波',           elem: 'fire',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に火属性の1.45倍攻撃' },
  { id: 'grand_deluge',     name: '大地熔解',         elem: 'earth', type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  desc: '敵全体に地属性の1.50倍攻撃' },
  { id: 'frost_bite',       name: '灼熱の牙',         elem: 'fire',  type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'burn', chance: 0.55, duration: 3 }, desc: '火属性1.65倍攻撃＋55%の確率で火傷を付与' },
  { id: 'icicle_lance',     name: '炎の槍',           elem: 'fire',  type: 'attack', mult: 1.80, rate: 0.24, aoe: false, critBonus: 0.25, desc: 'クリティカル率+25%の火属性1.80倍攻撃' },
  { id: 'blizzard_breath',  name: '熱風の羽吹雪',     elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  debuff: { stat: 'ct', val: 0.18, duration: 3 }, desc: '敵全体に空属性1.45倍攻撃＋敵全体のCT速度18%低下' },
  { id: 'absolute_zero',    name: '地熱の噴出',       elem: 'earth', type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  status: { id: 'burn', chance: 0.45, duration: 3 }, desc: '敵全体に地属性1.45倍攻撃＋45%の確率で火傷を付与' },
  { id: 'hydro_break',      name: '紅蓮角砕き',       elem: 'fire',  type: 'attack', mult: 1.70, rate: 0.24, aoe: false, debuff: { stat: 'atk', val: 0.20, duration: 3 }, desc: '火属性1.70倍攻撃＋3ターン敵の攻撃力を20%低下' },
  { id: 'healing_rain_atk', name: '紅蓮の業火',       elem: 'fire',  type: 'attack', mult: 1.85, rate: 0.23, aoe: false, status: { id: 'burn', chance: 0.45, duration: 3 }, desc: '火属性1.85倍攻撃＋45%の確率で火傷を付与' },

  // === ステージ5: 氷結の雪原 (41-50) ===
  { id: 'earth_spike',      name: '氷柱弾',           elem: 'water', type: 'attack', mult: 1.75, rate: 0.25, aoe: false, desc: '水属性の1.75倍単体攻撃' },
  { id: 'rock_crush',       name: '氷牙砕き',         elem: 'water', type: 'attack', mult: 1.85, rate: 0.24, aoe: false, desc: '水属性の1.85倍重撃' },
  { id: 'earth_quake',      name: '吹雪の急降下',     elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に空属性の1.45倍攻撃' },
  { id: 'sand_blast',       name: '雪崩嵐',           elem: 'earth', type: 'attack', mult: 1.40, rate: 0.24, aoe: true,  status: { id: 'blind', chance: 0.45, duration: 3 }, desc: '敵全体に地属性1.40倍攻撃＋45%の確率で暗闇を付与' },
  { id: 'stone_slam',       name: '氷結撃',           elem: 'water', type: 'attack', mult: 1.65, rate: 0.24, aoe: false, status: { id: 'freeze', chance: 0.35, duration: 1 }, desc: '水属性1.65倍攻撃＋35%の確率で凍結を付与' },
  { id: 'gravity_press',    name: '結晶圧迫',         elem: 'earth', type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  debuff: { stat: 'ct', val: 0.20, duration: 3 }, desc: '敵全体に地属性1.45倍攻撃＋敵全体のCT速度20%低下' },
  { id: 'terra_guard_strike', name: '極光の守り',     elem: 'light', type: 'attack', mult: 1.65, rate: 0.25, aoe: false, buff: { target: 'self', stat: 'def', val: 0.25, duration: 3 }, desc: '光属性1.65倍攻撃＋3ターン自身の防御力を25%上昇' },
  { id: 'tectonic_rift',    name: '氷嵐の裂け目',     elem: 'sky',   type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  debuff: { stat: 'def', val: 0.15, duration: 3 }, desc: '敵全体に空属性1.50倍攻撃＋敵全体の防御力15%低下' },
  { id: 'wind_slash',       name: '闇氷の爪斬',       elem: 'dark',  type: 'attack', mult: 1.85, rate: 0.24, aoe: false, desc: '闇属性の1.85倍素早い斬撃' },
  { id: 'gale_arrow',       name: '絶対氷ブレス',     elem: 'water', type: 'attack', mult: 1.50, rate: 0.23, aoe: true,  status: { id: 'freeze', chance: 0.25, duration: 1 }, desc: '敵全体に水属性1.50倍攻撃＋25%の確率で凍結を付与' },

  // === ステージ6: 天空の浮島 (51-60) ===
  { id: 'aero_cutter',      name: '雲切り弾',         elem: 'sky',   type: 'attack', mult: 1.75, rate: 0.25, aoe: false, desc: '空属性の1.75倍斬撃' },
  { id: 'sky_dive',         name: '急降下撃',         elem: 'sky',   type: 'attack', mult: 1.90, rate: 0.23, aoe: false, desc: '空属性の1.90倍強襲' },
  { id: 'sky_volley',       name: '羽根の嵐',         elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に空属性の1.45倍射撃' },
  { id: 'gale_storm',       name: '烈風陣',           elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に空属性の1.45倍魔法' },
  { id: 'tempest_wing',     name: '大旋風',           elem: 'sky',   type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  desc: '敵全体に空属性の1.50倍魔法' },
  { id: 'thunder_claw',     name: '聖雷の蹄',         elem: 'light', type: 'attack', mult: 1.70, rate: 0.25, aoe: false, status: { id: 'paralysis', chance: 0.40, duration: 2 }, desc: '光属性1.70倍攻撃＋40%の確率で麻痺を付与' },
  { id: 'spark_chain',      name: '連鎖雷撃',         elem: 'sky',   type: 'attack', mult: 1.40, rate: 0.23, aoe: true,  status: { id: 'paralysis', chance: 0.32, duration: 2 }, desc: '敵全体に空属性1.40倍攻撃＋32%の確率で麻痺を付与' },
  { id: 'lightning_spear',  name: '浮岩の槍',         elem: 'earth', type: 'attack', mult: 1.85, rate: 0.23, aoe: false, ignoreDef: 0.25, desc: '防御25%を無視する地属性1.85倍槍撃' },
  { id: 'tailwind_strike',  name: '祝福の追い風',     elem: 'light', type: 'attack', mult: 1.60, rate: 0.25, aoe: false, buff: { target: 'party', stat: 'ct', val: 0.15, duration: 3 }, desc: '光属性1.60倍攻撃＋味方全体のCT速度を15%上昇' },
  { id: 'gale_blind',       name: '暴風目潰し',       elem: 'sky',   type: 'attack', mult: 1.55, rate: 0.25, aoe: false, status: { id: 'blind', chance: 0.55, duration: 3 }, desc: '空属性1.55倍攻撃＋55%の確率で暗闇を付与' },

  // === ステージ7: 幽玄の沼地 (61-70) ===
  { id: 'heaven_thunder',   name: '激流弾',           elem: 'water', type: 'attack', mult: 1.75, rate: 0.25, aoe: false, desc: '水属性の1.75倍単体攻撃' },
  { id: 'shadow_bite',      name: '毒舌噛み',         elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.25, aoe: false, status: { id: 'poison', chance: 0.60, duration: 3 }, desc: '闇属性1.65倍攻撃＋60%の確率で毒を付与' },
  { id: 'shadow_fang',      name: '泥鋏砕き',         elem: 'earth', type: 'attack', mult: 1.85, rate: 0.24, aoe: false, desc: '地属性の1.85倍単体攻撃' },
  { id: 'dark_mist',        name: '濁流の霧',         elem: 'water', type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に水属性の1.45倍攻撃' },
  { id: 'shadow_wave',      name: '毒霧の波動',       elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  desc: '敵全体に闇属性の1.45倍魔法' },
  { id: 'abyss_orb',        name: '沼の鬼火',         elem: 'dark',  type: 'attack', mult: 1.85, rate: 0.23, aoe: false, desc: '闇属性の1.85倍魔法攻撃' },
  { id: 'venom_fang',       name: '腐根の絡撃',       elem: 'earth', type: 'attack', mult: 1.60, rate: 0.25, aoe: false, status: { id: 'poison', chance: 0.60, duration: 3 }, desc: '地属性1.60倍攻撃＋60%の確率で毒を付与' },
  { id: 'deadly_venom',     name: '吸血毒針',         elem: 'dark',  type: 'attack', mult: 1.60, rate: 0.24, aoe: false, status: { id: 'deadly_poison', chance: 0.45, duration: 3 }, desc: '闇属性1.60倍攻撃＋45%の確率で猛毒を付与' },
  { id: 'toxic_cloud',      name: '沼地の甲殻弾',     elem: 'water', type: 'attack', mult: 1.40, rate: 0.23, aoe: true,  status: { id: 'poison', chance: 0.45, duration: 3 }, desc: '敵全体に水属性1.40倍攻撃＋45%の確率で毒を付与' },
  { id: 'blood_drain',      name: '水竜の吸血牙',     elem: 'water', type: 'attack', mult: 1.75, rate: 0.24, aoe: false, drain: 0.25, desc: '水属性1.75倍攻撃＋与ダメージの25%を吸収回復' },

  // === ステージ8: 竜の渓谷 (71-80) ===
  { id: 'soul_harvest',     name: '小竜の炎嵐',       elem: 'fire',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に火属性の1.45倍攻撃' },
  { id: 'curse_bolt',       name: '岩鱗の魔弾',       elem: 'earth', type: 'attack', mult: 1.70, rate: 0.24, aoe: false, debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '地属性1.70倍攻撃＋3ターン敵の防御力を20%低下' },
  { id: 'nightmare_gaze',   name: '飛竜の威圧',       elem: 'sky',   type: 'attack', mult: 1.45, rate: 0.22, aoe: true,  debuff: { stat: 'atk', val: 0.18, duration: 3 }, desc: '敵全体に空属性1.45倍攻撃＋敵全体の攻撃力18%低下' },
  { id: 'abyssal_doom',     name: '流砂の崩壊',       elem: 'earth', type: 'attack', mult: 1.80, rate: 0.23, aoe: false, debuff: { stat: 'def', val: 0.20, duration: 3 }, desc: '地属性1.80倍攻撃＋3ターン敵の防御力を20%低下' },
  { id: 'light_ray',        name: '蒼海の閃流',       elem: 'water', type: 'attack', mult: 1.80, rate: 0.24, aoe: false, desc: '水属性の1.80倍単体攻撃' },
  { id: 'holy_shield_bash', name: '石化の睨み',       elem: 'dark',  type: 'attack', mult: 1.65, rate: 0.24, aoe: false, status: { id: 'paralysis', chance: 0.45, duration: 2 }, desc: '闇属性1.65倍攻撃＋45%の確率で麻痺を付与' },
  { id: 'light_slash',      name: '炎獣の爪斬',       elem: 'fire',  type: 'attack', mult: 1.90, rate: 0.23, aoe: false, desc: '火属性の1.90倍斬撃' },
  { id: 'holy_beam',        name: '大地の咆哮',       elem: 'earth', type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  desc: '敵全体に地属性の1.45倍攻撃' },
  { id: 'radiant_burst',    name: '大地竜の震撃',     elem: 'earth', type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  desc: '敵全体に地属性の1.50倍攻撃' },
  { id: 'flash_flare',      name: '紅蓮の閃炎',       elem: 'fire',  type: 'attack', mult: 1.60, rate: 0.25, aoe: false, status: { id: 'burn', chance: 0.55, duration: 3 }, desc: '火属性1.60倍攻撃＋55%の確率で火傷を付与' },

  // === ステージ9: 魔王城前 (81-90) ===
  { id: 'sacred_smite',     name: '悪戯の鉄槌',       elem: 'dark',  type: 'attack', mult: 1.70, rate: 0.24, aoe: false, status: { id: 'stun', chance: 0.25, duration: 1 }, desc: '闇属性1.70倍攻撃＋25%の確率で気絶させる' },
  { id: 'divine_purge',     name: '剛牛の斧薙ぎ',     elem: 'earth', type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  desc: '敵全体に地属性の1.50倍攻撃' },
  { id: 'solar_strike',     name: '冥府の一閃',       elem: 'dark',  type: 'attack', mult: 1.80, rate: 0.23, aoe: false, buff: { target: 'self', stat: 'atk', val: 0.20, duration: 3 }, desc: '闇属性1.80倍攻撃＋3ターン自身の攻撃力を20%上昇' },
  { id: 'angelic_ray',      name: '幽馬の疾駆',       elem: 'dark',  type: 'attack', mult: 1.60, rate: 0.24, aoe: false, drain: 0.20, desc: '闇属性1.60倍攻撃＋与ダメージの20%を回復' },
  { id: 'minor_heal',       name: '嘆きの霊唱',       elem: 'dark',  type: 'heal',   mult: 0, power: 0.20, rate: 0.24, aoe: false, desc: 'HPが減っている味方1体を最大HPの20%回復する' },
  { id: 'party_heal',       name: '炎狗の咆哮',       elem: 'fire',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  buff: { target: 'party', stat: 'atk', val: 0.12, duration: 2 }, desc: '敵全体に火属性1.45倍攻撃＋味方の攻撃力12%上昇' },
  { id: 'grand_heal',       name: '灼熱の毒尾',       elem: 'fire',  type: 'attack', mult: 1.60, rate: 0.24, aoe: false, status: { id: 'poison', chance: 0.55, duration: 3 }, desc: '火属性1.60倍攻撃＋55%の確率で毒を付与' },
  { id: 'regen_breeze',     name: '不死の魔風',       elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  status: { id: 'curse', chance: 0.45, duration: 3 }, desc: '敵全体に闇属性1.45倍攻撃＋45%の確率で呪いを付与' },
  { id: 'aqua_cure',        name: '魔界の浄火',       elem: 'dark',  type: 'attack', mult: 1.45, rate: 0.23, aoe: true,  status: { id: 'burn', chance: 0.45, duration: 3 }, desc: '敵全体に闇属性1.45倍攻撃＋45%の確率で火傷を付与' },
  { id: 'holy_barrier',     name: '魔王の暗黒壁',     elem: 'dark',  type: 'heal',   mult: 0, power: 0.08, shield: 0.22, rate: 0.22, aoe: true, desc: '味方全体を8%回復＋最大HP22%分のシールドを付与' },

  // === ステージ10: 創世の神殿 (91-100) ===
  { id: 'earth_aegis',      name: '聖光の守護壁',     elem: 'light', type: 'heal',   mult: 0, power: 0.06, shield: 0.24, rate: 0.22, aoe: true, desc: '味方全体を6%回復＋最大HP24%分のシールドを付与' },
  { id: 'war_cry',          name: '天翔の雄叫び',     elem: 'sky',   type: 'buff',   mult: 0, rate: 0.24, aoe: true,  buff: { target: 'party', stat: 'atk', val: 0.22, duration: 3 }, desc: '3ターン味方全体の攻撃力を22%上昇させる' },
  { id: 'iron_formation',   name: '砂漠の聖陣',       elem: 'light', type: 'buff',   mult: 0, rate: 0.24, aoe: true,  buff: { target: 'party', stat: 'def', val: 0.26, duration: 3 }, desc: '3ターン味方全体の防御力を26%上昇させる' },
  { id: 'haste_wind',       name: '神金属の加速',     elem: 'earth', type: 'buff',   mult: 0, rate: 0.22, aoe: true,  haste: true, hasteMul: 1.30, ctBoost: 0.35, duration: 8.0, buff: { target: 'party', stat: 'ct', val: 0.30, duration: 8 }, desc: '8秒間味方全体のCT速度を30%上昇＋即時CT+35%' },
  { id: 'hero_anthem',      name: '聖角の讃歌',       elem: 'light', type: 'buff',   mult: 0, rate: 0.20, aoe: true,  buff: { target: 'party', stat: 'all', val: 0.16, duration: 3 }, desc: '3ターン味方全体の攻撃・防御・CT速度を16%上昇' },
  { id: 'berserk_rage',     name: '天空王の咆哮',     elem: 'sky',   type: 'buff',   mult: 0, rate: 0.22, aoe: false, buff: { target: 'self', stat: 'atk', val: 0.38, duration: 3 }, debuff: { target: 'self', stat: 'def', val: 0.18, duration: 3 }, desc: '3ターン自身の防御-18%と引き換えに攻撃+38%' },
  { id: 'focus_mind',       name: '深海の精神集中',   elem: 'water', type: 'buff',   mult: 0, rate: 0.24, aoe: false, buff: { target: 'self', stat: 'crit', val: 0.30, duration: 3 }, desc: '3ターン自身のクリティカル率を30%上昇させる' },
  { id: 'mirror_stance',    name: '不死鳥の鏡炎',     elem: 'fire',  type: 'buff',   mult: 0, rate: 0.22, aoe: false, buff: { target: 'self', stat: 'reflect', val: 0.30, duration: 3 }, desc: '3ターン受けたダメージの30%を相手に反射する' },
  { id: 'dragon_aura',      name: '熾天使の光輪',     elem: 'light', type: 'buff',   mult: 0, rate: 0.20, aoe: true,  buff: { target: 'party', stat: 'atk', val: 0.22, duration: 3 }, buff2: { target: 'party', stat: 'ct', val: 0.12, duration: 3 }, desc: '3ターン味方全体の攻撃+22%・CT速度+12%' },
  { id: 'intimidate_roar',  name: '創世竜の威光',     elem: 'light', type: 'attack', mult: 1.50, rate: 0.22, aoe: true,  buff: { target: 'party', stat: 'all', val: 0.10, duration: 2 }, desc: '敵全体に光属性1.50倍攻撃＋味方全体の全能力10%上昇' },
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
