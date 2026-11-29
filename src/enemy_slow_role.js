const {Dex} = require('pokemon-showdown');
const dex = Dex.mod('gen4');

function evaluateSlowRole(baseStats, moves = []) {
    const ids = new Set(moves.map(m=>dex.moves.get(m).id));
    const reasons = [];
    if (ids.has('gyroball')) reasons.push('Gyro Ball');
    if (ids.has('trickroom')) reasons.push('Trick Room');
    if (ids.has('payback')) reasons.push('Payback');
    if (ids.has('metalburst')) reasons.push('Metal Burst');
    return {
        baseSpeed: baseStats.spe,
        speedIncentives: reasons,
        slowPivot: ids.has('uturn') || ids.has('batonpass'),
        hasSlowIncentive: reasons.length > 0
    };
}

module.exports = {evaluateSlowRole};
