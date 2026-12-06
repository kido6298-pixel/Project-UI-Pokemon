const assert = require("node:assert/strict");
const { Battle, Teams } = require("pokemon-showdown");

const results = [];

for (const move of ["wrap", "firespin"]) {
    for (let trial = 0; trial < 16; trial++) {
        const battle = new Battle({
            formatid: "gen4customgame",
            seed: [1600, 2600 + trial, 3600, 4600],
            send() {}
        });

        try {
            const team = Teams.pack([{
                species: "Blastoise",
                ability: "Torrent",
                moves: ["Splash"],
                level: 50,
                nature: "Hardy"
            }]);

            battle.setPlayer("p1", {
                name: "Target", team
            });

            battle.setPlayer("p2", {
                name: "Source", team
            });

            if (battle.requestState === "teampreview") {
                battle.makeChoices("team 1", "team 1");
            }

            const target = battle.p1.active[0];
            const source = battle.p2.active[0];

            assert.ok(target.addVolatile(
                "partiallytrapped",
                source,
                battle.dex.moves.get("wrap")
            ));

            battle.makeChoices("move 1", "move 1");

            const snapshot = () => {
                const effect = target.volatiles.partiallytrapped;
                return effect ? {
                    duration: effect.duration,
                    move: effect.sourceEffect.id,
                    sameSource: effect.source === source
                } : null;
            };

            const before = snapshot();
            assert.ok(before);

            const accepted = Boolean(target.addVolatile(
                "partiallytrapped",
                source,
                battle.dex.moves.get(move)
            ));

            const after = snapshot();

            results.push({
                move,
                accepted,
                unchanged:
                    JSON.stringify(before) === JSON.stringify(after)
            });
        } finally {
            battle.destroy();
        }
    }
}

console.log("=== REAPPLICATION SUMMARY ===");

for (const move of ["wrap", "firespin"]) {
    const group = results.filter(r => r.move === move);

    console.log(JSON.stringify({
        move,
        trials: group.length,
        accepted: group.filter(r => r.accepted).length,
        unchanged: group.filter(r => r.unchanged).length
    }));
}

assert.equal(results.length, 32);

for (const move of ["wrap", "firespin"]) {
    const group = results.filter(r => r.move === move);

    assert.equal(group.length, 16);
    assert.equal(group.filter(r => r.accepted).length, 0);
    assert.equal(group.filter(r => r.unchanged).length, 16);
}

assert.equal(results.filter(r => r.accepted).length, 0);
assert.equal(results.filter(r => r.unchanged).length, 32);
console.log("Reference observations: 32/32");
console.log("Source modification: NONE");
console.log("NEXT: BINDING REAPPLICATION PATCH");
