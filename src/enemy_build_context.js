const {evaluateRoles} = require('./enemy_role_prior');
const {evaluateSlowRole} = require('./enemy_slow_role');

function evaluateBuildContext(baseStats, moves = []) {
    return {
        roles: evaluateRoles(baseStats, moves),
        speed: evaluateSlowRole(baseStats, moves)
    };
}

module.exports = {evaluateBuildContext};
