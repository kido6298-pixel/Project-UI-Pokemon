const { predictDamage } = require('./damage');
const {resolveHiddenPowerMove} = require('./enemy_hidden_power_move');

function updateBuildsFromDamage({
    builds,
    own,
    enemyMove,
    observedDamage,
    field = {},
    moveOptions = {},
    tolerance = 0,
    reliability = 0.95,
    resolveHiddenPower = false
}) {
    if (!builds?.length) {
        throw new Error('No enemy builds');
    }

    if (!Number.isInteger(observedDamage) ||
        observedDamage <= 0) {
        throw new Error('Invalid observed damage');
    }

    if (!(reliability >= 0 && reliability < 1)) {
        throw new Error('Invalid reliability');
    }

    if (!Number.isInteger(tolerance) || tolerance < 0) {
        throw new Error('Invalid tolerance');
    }

    const updated = builds.map(build => {
        const resolved = resolveHiddenPower
            ? resolveHiddenPowerMove({
                attacker: build.config,
                move: enemyMove,
                moveOptions
            })
            : {
                move: enemyMove,
                moveOptions,
                compatible: true
            };

        if (!resolved.compatible) {
            return {
                ...build,
                previousProbability: build.probability,
                probability: 0,
                predictedMin: null,
                predictedMax: null,
                matches: 0,
                matchRate: 0,
                likelihood: 0,
                typeCompatible: false
            };
        }

        const prediction = predictDamage({
            attacker: build.config,
            defender: own,
            move: resolved.move,
            field,
            moveOptions: resolved.moveOptions
        });

        if (!prediction.rolls?.length) {
            throw new Error('Unsupported damage distribution');
        }

        const matches = prediction.rolls.filter(
            damage => Math.abs(
                damage - observedDamage
            ) <= tolerance
        ).length;

        const matchRate =
            matches / prediction.rolls.length;

        const likelihood =
            reliability * matchRate +
            (1 - reliability) / 16;

        return {
            ...build,
            previousProbability: build.probability,
            probability:
                build.probability * likelihood,
            typeCompatible: true,
            predictedMin: prediction.min,
            predictedMax: prediction.max,
            matches,
            matchRate,
            likelihood
        };
    });

    const evidence = updated.reduce(
        (sum, build) => sum + build.probability,
        0
    );

    if (evidence <= 0) {
        if (resolveHiddenPower &&
            updated.every(build => build.previousProbability === 0 || build.typeCompatible === false)) {
            return {
                contradiction: true,
                evidence: 0,
                observedDamage,
                enemyMove,
                builds: structuredClone(builds)
            };
        }

        throw new Error('Invalid evidence');
    }

    const contradiction = updated.every(
        build => build.previousProbability === 0 || build.matches === 0
    );

    return {
        contradiction,
        evidence,
        observedDamage,
        enemyMove,
        builds: updated.map(build => ({
            ...build,
            probability: build.probability / evidence
        })).sort(
            (a, b) => b.probability - a.probability
        )
    };
}

module.exports = { updateBuildsFromDamage };
