// 戦車・砲撃支援管理 (vehicle.js)
const TANK_SPECS = [
  { tier: 1, name: '軽装バリスタ車', baseAtk: 25,   interval: 3.4 },
  { tier: 2, name: '鉄輪キャノン車', baseAtk: 80,   interval: 3.2 },
  { tier: 3, name: '蒸気装甲車',     baseAtk: 250,  interval: 3.0 },
  { tier: 4, name: '魔導軽戦車',     baseAtk: 780,  interval: 2.9 },
  { tier: 5, name: '鋼鉄中戦車',     baseAtk: 2400, interval: 2.8 },
  { tier: 6, name: '重装攻城戦車',   baseAtk: 7500, interval: 2.7 }
];

function getTankSpec(tier) {
  return TANK_SPECS.find(t => t.tier === Number(tier)) || null;
}

function getTankLevel() {
  return 1;
}

function getTankUpgradeCost() {
  return 0;
}

function getTankSupportAtk() {
  const spec = getTankSpec(landTankTier);
  if (!spec) return 0;
  return spec.baseAtk;
}

function getTankInterval() {
  const spec = getTankSpec(landTankTier);
  return spec ? spec.interval : 3.4;
}

function updateVehicleUI() {
}

function upgradeUnit() {
}
