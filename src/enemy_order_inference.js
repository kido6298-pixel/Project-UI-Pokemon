const { predictOrder } = require('./speed');

function updateBuildsFromOrder({
    builds,
    own,
    ownPriority = 0,
    enemyPriority = 0,
    ownFirst,
    trickRoom = false,
    reliability = 0.98,
    mechanics = 'legacy',
    ownContext = {},
    enemyContext = {}
}) {
    if (!builds?.length) {
        throw new Error('No enemy builds');
    }

    if (typeof ownFirst !== 'boolean') {
        throw new Error('Invalid observed order');
    }

    if (!(reliability >= 0.5 &&
          reliability <= 1)) {
        throw new Error('Invalid reliability');
    }

    const predictions=builds.map(build =>
        predictOrder({
            attacker:own,
            defender:build.config,
            attackerPriority:ownPriority,
            defenderPriority:enemyPriority,
            trickRoom,
            mechanics,
            attackerContext:ownContext,
            defenderContext:enemyContext
        })
    );

    if(mechanics==='gen4'){
        const unresolved=predictions.filter(
            (order,index)=>
                builds[index].probability>0 &&
                order.firstChance===null
        );

        if(unresolved.length){
            return {
                contradiction:false,
                deferred:true,
                reason:'unresolved-action-order',
                unresolvedCount:unresolved.length,
                evidence:1,
                builds:structuredClone(builds)
            };
        }
    }

    const updated = builds.map((build,index) => {
        const order=predictions[index];

        if(mechanics==='gen4' &&
           build.probability===0 &&
           order.firstChance===null){
            return {
                ...build,
                previousProbability:0,
                probability:0,
                likelihood:1,
                predictedOwnFirst:null,
                ownSpeed:order.attackerSpeed,
                enemySpeed:order.defenderSpeed
            };
        }

        const predicted = ownFirst
            ? order.firstChance
            : 1 - order.firstChance;

        const likelihood =
            predicted * reliability +
            (1 - predicted) * (1 - reliability);

        return {
            ...build,
            previousProbability: build.probability,
            probability:
                build.probability * likelihood,
            likelihood,
            predictedOwnFirst: order.firstChance,
            ownSpeed: order.attackerSpeed,
            enemySpeed: order.defenderSpeed
        };
    });

    const evidence = updated.reduce(
        (sum, b) => sum + b.probability, 0
    );

    if (evidence <= 0) {
        return {
            contradiction: true,
            evidence,
            builds
        };
    }

    return {
        contradiction: false,
        evidence,
        builds: updated.map(build => ({
            ...build,
            probability:
                build.probability / evidence
        })).sort(
            (a, b) =>
                b.probability - a.probability
        )
    };
}

module.exports = { updateBuildsFromOrder };
