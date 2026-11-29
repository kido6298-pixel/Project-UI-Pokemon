const assert = require('node:assert/strict');

const {
    estimateEnemyBuilds
} = require('../src/enemy_builds');

const {
    mergeBuilds,
    selectEnemyBuilds
} = require('../src/enemy_build_selection');

const examples = [
    {
        species: 'Garchomp',
        moves: ['Earthquake', 'Dragon Claw']
    },
    {
        species: 'Starmie',
        moves: ['Surf', 'Ice Beam']
    },
    {
        species: 'Suicune',
        moves: ['Surf'],
        item: 'Leftovers'
    },
    {
        species: 'Metagross',
        moves: ['Meteor Mash'],
        item: 'Choice Scarf'
    }
];

const summary = [];

for (const observed of examples) {
    const original = estimateEnemyBuilds(observed);
    const merged = mergeBuilds(original);

    assert.ok(Math.abs(
        merged.reduce(
            (sum, b) => sum + b.probability, 0
        ) - 1
    ) < 1e-9);

    const result = selectEnemyBuilds(observed, 5);

    assert.ok(result.selectedCount <= 5);
    assert.ok(result.coverage > 0);
    assert.ok(result.coverage <= 1 + 1e-9);

    assert.ok(Math.abs(
        result.builds.reduce(
            (sum, b) => sum + b.probability, 0
        ) - 1
    ) < 1e-9);

    // Candidate counts must follow the estimator and
    // preserve every original candidate during merging.
    assert.equal(
        result.originalCount,
        original.length
    );

    assert.equal(
        result.mergedCount,
        merged.length
    );

    assert.ok(
        merged.length <= original.length
    );

    assert.equal(
        merged.reduce(
            (sum,b)=>sum+b.names.length,0
        ),
        original.length
    );

    assert.equal(
        result.selectedCount,
        Math.min(5,merged.length)
    );

    assert.ok(Math.abs(
        result.builds.reduce(
            (sum,b)=>sum+b.originalProbability,0
        )-result.coverage
    )<1e-9);

    if (observed.item) {
        assert.ok(
            [...original,...merged,...result.builds]
                .every(
                    b=>b.config.item===observed.item
                )
        );
    }

    if (observed.species === 'Metagross') {

        // Current expanded template universe.
        // Preserve both count and merge semantics.
        assert.equal(original.length,13);
        assert.equal(merged.length,11);

        const expectedPairs=[
            ['Fast Physical','Scarf Physical'],
            ['Fast Special','Scarf Special']
        ];

        for(const pair of expectedPairs){

            const group=merged.find(
                b=>pair.every(
                    name=>b.names.includes(name)
                )
            );

            assert.ok(
                group,
                'Missing merged pair: '+pair.join(' + ')
            );

            assert.equal(group.names.length,2);

            const expectedProbability=
                original.filter(
                    b=>pair.includes(b.name)
                ).reduce(
                    (sum,b)=>sum+b.probability,0
                );

            assert.ok(
                Math.abs(
                    group.probability-
                    expectedProbability
                )<1e-9
            );
        }

        const all=selectEnemyBuilds(
            observed,merged.length
        );

        assert.equal(
            all.selectedCount,
            merged.length
        );

        assert.ok(
            Math.abs(all.coverage-1)<1e-9
        );

        assert.deepEqual(
            result,
            selectEnemyBuilds(observed,5)
        );
    }

    if (!observed.item) {
        assert.ok(result.builds.some(
            b => b.config.item === 'Choice Scarf'
        ));
    }

    console.log('\n=== ' + observed.species + ' ===');

    console.table(result.builds.map(build => ({
        Build: build.names.join(' + '),
        Item: build.config.item || 'Unknown',
        HP: build.maxHP,
        ATK: build.stats.atk,
        DEF: build.stats.def,
        SPA: build.stats.spa,
        SPD: build.stats.spd,
        SPE: build.stats.spe,
        Original: (
            build.originalProbability * 100
        ).toFixed(2) + '%',
        SearchWeight: (
            build.probability * 100
        ).toFixed(2) + '%'
    })));

    summary.push({
        Species: observed.species,
        Original: result.originalCount,
        Merged: result.mergedCount,
        Selected: result.selectedCount,
        Coverage: (
            result.coverage * 100
        ).toFixed(2) + '%'
    });
}

console.log('\n=== BUILD SELECTION SUMMARY ===');
console.table(summary);

console.log('\nENEMY BUILD SELECTION TEST: PASS');
