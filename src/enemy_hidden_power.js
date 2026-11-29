const {normalizeIVs} = require('./enemy_stat_candidates');

const TYPES = [
    'Fighting','Flying','Poison','Ground',
    'Rock','Bug','Ghost','Steel',
    'Fire','Water','Grass','Electric',
    'Psychic','Ice','Dragon','Dark'
];

function hiddenPower(ivs = {}) {
    const v = normalizeIVs(ivs);
    const order = ['hp','atk','def','spe','spa','spd'];
    let a = 0, b = 0;
    order.forEach((s,i) => {
        a += (v[s] & 1) << i;
        b += ((v[s] >> 1) & 1) << i;
    });
    return {
        type: TYPES[Math.floor(a * 15 / 63)],
        power: Math.floor(b * 40 / 63) + 30
    };
}

module.exports = {hiddenPower};
