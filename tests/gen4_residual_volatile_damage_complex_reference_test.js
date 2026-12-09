"use strict";

const assertPersistent =
    require("node:assert/strict");

const childProcess =
    require("node:child_process");

const pathPersistent =
    require("node:path");

const cryptoPersistent =
    require("node:crypto");

const generatorCode = "\"use strict\";\n\nconst assert = require(\"node:assert/strict\");\nconst {Battle,Teams,Dex} = require(\"pokemon-showdown\");\n\nconst dex = Dex.mod(\"gen4\");\n\nconst scenarios = [\n    {name:\"nightmare_basic\",nightmare:true},\n    {name:\"curse_basic\",curse:true},\n    {name:\"nightmare_curse\",nightmare:true,curse:true},\n\n    {name:\"nightmare_sand\",nightmare:true,weather:\"sandstorm\"},\n    {name:\"curse_sand\",curse:true,weather:\"sandstorm\"},\n    {name:\"nightmare_hail\",nightmare:true,weather:\"hail\"},\n    {name:\"curse_hail\",curse:true,weather:\"hail\"},\n\n    {name:\"curse_burn\",curse:true,status:\"brn\"},\n    {name:\"curse_poison\",curse:true,status:\"psn\"},\n    {name:\"curse_toxic\",curse:true,status:\"tox\"},\n\n    {name:\"nightmare_leftovers\",nightmare:true,item:\"Leftovers\",hp:100},\n    {name:\"curse_leftovers\",curse:true,item:\"Leftovers\",hp:100},\n    {name:\"both_leftovers\",nightmare:true,curse:true,item:\"Leftovers\",hp:100},\n\n    {name:\"nightmare_sitrus\",nightmare:true,item:\"Sitrus Berry\",hp:100},\n    {name:\"curse_sitrus\",curse:true,item:\"Sitrus Berry\",hp:100},\n    {name:\"both_sitrus\",nightmare:true,curse:true,item:\"Sitrus Berry\",hp:100},\n    {name:\"both_sitrus_lethal\",nightmare:true,curse:true,item:\"Sitrus Berry\",hp:77},\n\n    {name:\"nightmare_shed_skin\",nightmare:true,targetAbility:\"Shed Skin\"},\n    {name:\"both_shed_skin\",nightmare:true,curse:true,targetAbility:\"Shed Skin\"},\n    {name:\"nightmare_bad_dreams\",nightmare:true,sourceAbility:\"Bad Dreams\"},\n    {name:\"both_bad_dreams\",nightmare:true,curse:true,sourceAbility:\"Bad Dreams\"},\n\n    {name:\"both_magic_guard\",nightmare:true,curse:true,targetAbility:\"Magic Guard\"},\n    {name:\"both_magic_guard_suppressed\",nightmare:true,curse:true,targetAbility:\"Magic Guard\",suppress:true},\n\n    {name:\"curse_burn_lethal_reserve\",curse:true,status:\"brn\",hp:19},\n    {name:\"curse_burn_lethal_final\",curse:true,status:\"brn\",hp:19,targetFinal:true},\n    {name:\"nightmare_lethal_reserve\",nightmare:true,hp:38},\n    {name:\"nightmare_lethal_final\",nightmare:true,hp:38,targetFinal:true},\n\n    {name:\"both_lethal_reserve\",nightmare:true,curse:true,hp:60},\n    {name:\"both_lethal_final\",nightmare:true,curse:true,hp:60,targetFinal:true},\n\n    {name:\"both_sides_curse_source_fast\",curse:true,sourceCurse:true,hp:38,sourceHP:38,sourceFinal:true,targetFinal:true,speed:\"source_fast\"},\n    {name:\"both_sides_curse_target_fast\",curse:true,sourceCurse:true,hp:38,sourceHP:38,sourceFinal:true,targetFinal:true,speed:\"target_fast\"},\n    {name:\"both_sides_curse_tie\",curse:true,sourceCurse:true,hp:38,sourceHP:38,sourceFinal:true,targetFinal:true,speed:\"tie\"},\n    {name:\"both_sides_curse_trick_room\",curse:true,sourceCurse:true,hp:38,sourceHP:38,sourceFinal:true,targetFinal:true,speed:\"source_fast\",trickRoom:true},\n\n    {name:\"nightmare_bad_dreams_source_fast\",nightmare:true,sourceAbility:\"Bad Dreams\",speed:\"source_fast\"},\n    {name:\"nightmare_bad_dreams_target_fast\",nightmare:true,sourceAbility:\"Bad Dreams\",speed:\"target_fast\"},\n    {name:\"nightmare_bad_dreams_tie\",nightmare:true,sourceAbility:\"Bad Dreams\",speed:\"tie\"},\n    {name:\"nightmare_bad_dreams_trick_room\",nightmare:true,sourceAbility:\"Bad Dreams\",speed:\"source_fast\",trickRoom:true},\n\n    {name:\"nightmare_shed_skin_bad_dreams_fast\",nightmare:true,targetAbility:\"Shed Skin\",sourceAbility:\"Bad Dreams\",speed:\"source_fast\"},\n    {name:\"nightmare_shed_skin_bad_dreams_slow\",nightmare:true,targetAbility:\"Shed Skin\",sourceAbility:\"Bad Dreams\",speed:\"target_fast\"},\n    {name:\"nightmare_shed_skin_bad_dreams_tr\",nightmare:true,targetAbility:\"Shed Skin\",sourceAbility:\"Bad Dreams\",speed:\"source_fast\",trickRoom:true},\n\n    {name:\"curse_application_source_final\",applyCurse:true,sourceHP:1,sourceFinal:true},\n    {name:\"curse_application_source_reserve\",applyCurse:true,sourceHP:1}\n];\n\nfunction setFor(species,ability,item=\"\",moves=[\"Splash\"]) {\n    return {\n        name:species,\n        species,\n        ability,\n        item,\n        moves,\n        level:50,\n        nature:\"Hardy\",\n        evs:{hp:0,atk:0,def:0,spa:0,spd:0,spe:0},\n        ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31}\n    };\n}\n\nfunction snapshot(p) {\n    return {\n        species:p.species.id,\n        hp:p.hp,\n        maxHP:p.maxhp,\n        baseMaxHP:p.baseMaxhp,\n        status:p.status,\n        nightmare:!!p.volatiles.nightmare,\n        curse:!!p.volatiles.curse,\n        item:p.item,\n        fainted:p.fainted,\n        active:p.isActive,\n        speed:p.speed\n    };\n}\n\nfunction validateSnapshot(p) {\n    assert.ok(Number.isInteger(p.hp));\n    assert.ok(p.hp\u003e=0 \u0026\u0026 p.hp\u003c=p.maxHP);\n}\n\nfunction assignStatus(p,status) {\n    p.status=status;\n\n    p.statusState={\n        id:status,\n        target:p\n    };\n\n    if (status===\"slp\") {\n        p.statusState.time=5;\n        p.statusState.startTime=5;\n    }\n\n    if (status===\"tox\") {\n        p.statusState.stage=2;\n    }\n}\n\nfunction runScenario(scenario,orientation,trial,index) {\n    let battle;\n\n    try {\n        const sourceTeam=[\n            setFor(\n                \"Gengar\",\n                scenario.sourceAbility || \"Levitate\",\n                \"\",\n                scenario.applyCurse?[\"Curse\"]:[\"Splash\"]\n            )\n        ];\n\n        const targetTeam=[\n            setFor(\n                \"Blastoise\",\n                scenario.targetAbility || \"Torrent\",\n                scenario.item || \"\"\n            )\n        ];\n\n        if (!scenario.sourceFinal) {\n            sourceTeam.push(\n                setFor(\"Pikachu\",\"Static\")\n            );\n        }\n\n        if (!scenario.targetFinal) {\n            targetTeam.push(\n                setFor(\"Raichu\",\"Static\")\n            );\n        }\n\n        battle=new Battle({\n            formatid:\"gen4customgame\",\n            seed:[\n                trial+1,\n                index+1,\n                orientation===\"own\"?17:29,\n                4\n            ],\n            send(){}\n        });\n\n        const targetOwn=orientation===\"own\";\n\n        battle.setPlayer(\"p1\",{\n            name:\"Own\",\n            team:Teams.pack(\n                targetOwn?targetTeam:sourceTeam\n            )\n        });\n\n        battle.setPlayer(\"p2\",{\n            name:\"Enemy\",\n            team:Teams.pack(\n                targetOwn?sourceTeam:targetTeam\n            )\n        });\n\n        if (battle.requestState===\"teampreview\") {\n            const targetChoice=\n                scenario.targetFinal?\"team 1\":\"team 12\";\n\n            const sourceChoice=\n                scenario.sourceFinal?\"team 1\":\"team 12\";\n\n            battle.makeChoices(\n                targetOwn?targetChoice:sourceChoice,\n                targetOwn?sourceChoice:targetChoice\n            );\n        }\n\n        const targetSide=targetOwn?battle.p1:battle.p2;\n        const sourceSide=targetOwn?battle.p2:battle.p1;\n\n        const target=targetSide.active[0];\n        const source=sourceSide.active[0];\n\n        assert.ok(target);\n        assert.ok(source);\n\n        if (scenario.nightmare) {\n            assignStatus(target,\"slp\");\n\n            assert.ok(\n                target.addVolatile(\n                    \"nightmare\",\n                    source,\n                    dex.moves.get(\"nightmare\")\n                )\n            );\n        }\n\n        if (scenario.status) {\n            assignStatus(target,scenario.status);\n        }\n\n        // Controlled pre-existing Curse state.\n        // Avoid repeating its application HP cost.\n\n        if (scenario.curse) {\n            target.volatiles.curse={\n                id:\"curse\",\n                target,\n                source\n            };\n        }\n\n        if (scenario.sourceCurse) {\n            source.volatiles.curse={\n                id:\"curse\",\n                target:source,\n                source:target\n            };\n        }\n\n        if (scenario.suppress) {\n            target.volatiles.gastroacid={\n                id:\"gastroacid\",\n                target\n            };\n\n            assert.equal(\n                target.ignoringAbility(),\n                true\n            );\n        }\n\n        if (scenario.weather) {\n            battle.field.setWeather(\n                scenario.weather,\n                source\n            );\n\n            assert.equal(\n                battle.field.weather,\n                scenario.weather\n            );\n        }\n\n        if (scenario.trickRoom) {\n            assert.ok(\n                battle.field.addPseudoWeather(\n                    \"trickroom\",\n                    source\n                )\n            );\n        }\n\n        // Control effective Speed through legal\n        // stat stages instead of replacing the\n        // residual ordering comparator.\n\n        if (scenario.speed===\"source_fast\") {\n            source.boosts.spe=2;\n            target.boosts.spe=-2;\n        }\n\n        if (scenario.speed===\"target_fast\") {\n            source.boosts.spe=-2;\n            target.boosts.spe=2;\n        }\n\n        if (scenario.speed===\"tie\") {\n            source.storedStats.spe=100;\n            target.storedStats.spe=100;\n\n            source.boosts.spe=0;\n            target.boosts.spe=0;\n        }\n\n        if (scenario.hp!==undefined) {\n            assert.ok(scenario.hp\u003c=target.maxhp);\n            target.hp=scenario.hp;\n        }\n\n        if (scenario.sourceHP!==undefined) {\n            assert.ok(scenario.sourceHP\u003c=source.maxhp);\n            source.hp=scenario.sourceHP;\n        }\n\n        const initial={\n            target:snapshot(target),\n            source:snapshot(source)\n        };\n\n        const start=battle.log.length;\n\n        battle.makeChoices(\"move 1\",\"move 1\");\n\n        const final={\n            target:snapshot(target),\n            source:snapshot(source)\n        };\n\n        validateSnapshot(initial.target);\n        validateSnapshot(initial.source);\n        validateSnapshot(final.target);\n        validateSnapshot(final.source);\n\n        const log=battle.log.slice(start);\n\n        // Showdown may emit split private/public HP\n        // messages. Retain one message per split.\n\n        const normalized=[];\n\n        for (let i=0;i\u003clog.length;i++) {\n            if (log[i].startsWith(\"|split|\")) {\n                if (i+1\u003clog.length) {\n                    normalized.push(log[i+1]);\n                }\n\n                i+=2;\n                continue;\n            }\n\n            normalized.push(log[i]);\n        }\n\n        const events=[];\n\n        for (const line of normalized) {\n            const parts=line.split(\"|\");\n            const kind=parts[1];\n\n            if (\n                kind===\"-damage\" ||\n                kind===\"-heal\" ||\n                kind===\"-curestatus\" ||\n                kind===\"-enditem\" ||\n                kind===\"-end\" ||\n                kind===\"faint\" ||\n                kind===\"win\" ||\n                kind===\"tie\"\n            ) {\n                let side=\"field\";\n\n                if (\n                    parts[2]?.startsWith(\n                        targetOwn?\"p1\":\"p2\"\n                    )\n                ) {\n                    side=\"target\";\n                } else if (\n                    parts[2]?.startsWith(\n                        targetOwn?\"p2\":\"p1\"\n                    )\n                ) {\n                    side=\"source\";\n                }\n\n                let cause=parts.find(\n                    value=\u003evalue.startsWith(\"[from]\")\n                ) || \"\";\n\n                if (kind===\"-enditem\" || kind===\"-end\") {\n                    cause=parts[3] || cause;\n                }\n\n                if (kind===\"-curestatus\") {\n                    cause=[\n                        parts[3] || \"\",\n                        cause\n                    ].join(\" \");\n                }\n\n                events.push({\n                    kind,\n                    side,\n                    cause\n                });\n            }\n        }\n\n        let winner=\"ongoing\";\n\n        if (battle.ended) {\n            if (!battle.winner) {\n                winner=\"draw\";\n            } else if (\n                battle.winner===targetSide.name\n            ) {\n                winner=\"target\";\n            } else if (\n                battle.winner===sourceSide.name\n            ) {\n                winner=\"source\";\n            } else {\n                throw new Error(\n                    \"Unknown winner: \"+battle.winner\n                );\n            }\n        }\n\n        const summary={\n            targetHP:final.target.hp,\n            sourceHP:final.source.hp,\n            targetStatus:final.target.status,\n            nightmare:final.target.nightmare,\n            curse:final.target.curse,\n            targetItem:final.target.item,\n            targetFainted:final.target.fainted,\n            sourceFainted:final.source.fainted,\n            winner,\n            requestState:battle.requestState || \"\",\n            events\n        };\n\n        return {\n            summary,\n            initial,\n            final,\n            log:normalized\n        };\n\n    } finally {\n        if (battle) battle.destroy();\n    }\n}\n\nconst trials=16;\nconst observations=[];\nconst failures=[];\n\nlet completed=0;\nlet errors=0;\n\nfor (let index=0;index\u003cscenarios.length;index++) {\n    const scenario=scenarios[index];\n    const variants=new Map();\n\n    for (const orientation of [\"own\",\"enemy\"]) {\n        for (let trial=0;trial\u003ctrials;trial++) {\n            try {\n                const result=runScenario(\n                    scenario,\n                    orientation,\n                    trial,\n                    index\n                );\n\n                completed++;\n\n                const key=JSON.stringify(result.summary);\n\n                if (!variants.has(key)) {\n                    variants.set(key,{\n                        count:0,\n                        summary:result.summary,\n                        sample:{\n                            orientation,\n                            trial,\n                            initial:result.initial,\n                            final:result.final,\n                            log:result.log\n                        }\n                    });\n                }\n\n                variants.get(key).count++;\n\n            } catch (error) {\n                errors++;\n\n                if (failures.length\u003c5) {\n                    failures.push({\n                        scenario:scenario.name,\n                        orientation,\n                        trial,\n                        error:error.message\n                    });\n                }\n            }\n        }\n    }\n\n    observations.push({\n        scenario:scenario.name,\n        variants:[...variants.values()]\n    });\n}\n\nconst expected=scenarios.length*2*trials;\n\nconst passed=\n    scenarios.length===42 \u0026\u0026\n    expected===1344 \u0026\u0026\n    completed===expected \u0026\u0026\n    errors===0;\n\nconsole.log(JSON.stringify({\n    scenarios:scenarios.length,\n    expected,\n    completed,\n    errors,\n    observations,\n    failures,\n    passed\n}));\n\nprocess.exitCode=passed?0:1;";

function normalizeReferenceTimestamps(input) {
    const result = structuredClone(input);
    let normalizedCount = 0;

    if (!Array.isArray(result.observations)) {
        throw new Error("Invalid reference observations");
    }

    for (const group of result.observations) {
        if (!Array.isArray(group.variants)) {
            throw new Error("Invalid reference variants");
        }

        for (const variant of group.variants) {
            if (!Array.isArray(variant.sample?.log)) {
                throw new Error("Invalid reference sample log");
            }

            variant.sample.log = variant.sample.log.map(
                line => {
                    if (
                        typeof line === "string" &&
                        /^\|t:\|\d+$/.test(line)
                    ) {
                        normalizedCount++;
                        return "|t:|<TIMESTAMP>";
                    }

                    return line;
                }
            );
        }
    }

    return {
        result,
        normalizedCount
    };
}

function generateReference() {
    const execution = childProcess.spawnSync(
        process.execPath,
        ["-"],
        {
            cwd: __dirname,
            input: generatorCode,
            encoding: "utf8",
            maxBuffer: 32 * 1024 * 1024,
            timeout: 120000
        }
    );

    if (execution.error) {
        throw execution.error;
    }

    assertPersistent.equal(
        execution.status,
        0,
        execution.stderr
    );

    const result = JSON.parse(
        execution.stdout.trim()
    );

    assertPersistent.equal(
        result.passed,
        true
    );

    assertPersistent.equal(
        result.completed,
        1344
    );

    assertPersistent.equal(
        result.errors,
        0
    );

    return result;
}

function digest(value) {
    return cryptoPersistent
        .createHash("sha256")
        .update(JSON.stringify(value))
        .digest("hex");
}

const liveReference = generateReference();
const secondReference = generateReference();

const originalDigest = digest(liveReference);
const secondDigest = digest(secondReference);

const normalizedFirst =
    normalizeReferenceTimestamps(liveReference);

const normalizedSecond =
    normalizeReferenceTimestamps(secondReference);

assertPersistent.deepEqual(
    normalizedFirst.result,
    normalizedSecond.result,
    "Live Showdown reproducibility mismatch"
);

assertPersistent.equal(
    digest(liveReference),
    originalDigest,
    "Original reference was modified"
);

assertPersistent.equal(
    digest(secondReference),
    secondDigest,
    "Second reference was modified"
);

assertPersistent.ok(
    normalizedFirst.normalizedCount > 0
);

assertPersistent.equal(
    normalizedFirst.normalizedCount,
    normalizedSecond.normalizedCount
);

const normalizationGuard =
    structuredClone(liveReference);

normalizationGuard.observations[0]
    .variants[0].summary.targetHP++;

assertPersistent.notEqual(
    digest(
        normalizeReferenceTimestamps(
            normalizationGuard
        ).result
    ),
    digest(normalizedFirst.result),
    "Normalization hid HP difference"
);

const logGuard =
    structuredClone(liveReference);

logGuard.observations[0]
    .variants[0].sample.log.push(
        "|-damage|test|1/154"
    );

assertPersistent.notEqual(
    digest(
        normalizeReferenceTimestamps(
            logGuard
        ).result
    ),
    digest(normalizedFirst.result),
    "Normalization hid battle log difference"
);

"use strict";

const assert = require("node:assert/strict");

const {
    evaluateVolatileDamageIntegration,
    collectVolatileDamageEvents
} = require(
    "../src/gen4_residual_volatile_damage_integration"
);

const {
    collectAbilityResidualEvents
} = require("../src/gen4_residual_ability_schedule");

const reference = liveReference;

assert.equal(reference.completed, 1344);
assert.equal(reference.errors, 0);

const SCENARIOS = [
    {
        name: "nightmare_basic",
        nightmare: true
    },
    {
        name: "curse_basic",
        curse: true
    },
    {
        name: "nightmare_curse",
        nightmare: true,
        curse: true
    },
    {
        name: "nightmare_shed_skin",
        nightmare: true,
        targetAbility: "Shed Skin"
    },
    {
        name: "both_shed_skin",
        nightmare: true,
        curse: true,
        targetAbility: "Shed Skin"
    },
    {
        name: "nightmare_bad_dreams",
        nightmare: true,
        sourceAbility: "Bad Dreams"
    },
    {
        name: "both_bad_dreams",
        nightmare: true,
        curse: true,
        sourceAbility: "Bad Dreams"
    },
    {
        name: "both_magic_guard",
        nightmare: true,
        curse: true,
        targetAbility: "Magic Guard"
    },
    {
        name: "both_magic_guard_suppressed",
        nightmare: true,
        curse: true,
        targetAbility: "Magic Guard",
        suppressed: true
    },
    {
        name: "nightmare_bad_dreams_source_fast",
        nightmare: true,
        sourceAbility: "Bad Dreams"
    },
    {
        name: "nightmare_bad_dreams_target_fast",
        nightmare: true,
        sourceAbility: "Bad Dreams",
        targetFast: true
    },
    {
        name: "nightmare_bad_dreams_tie",
        nightmare: true,
        sourceAbility: "Bad Dreams",
        tie: true
    },
    {
        name: "nightmare_bad_dreams_trick_room",
        nightmare: true,
        sourceAbility: "Bad Dreams",
        trickRoom: true
    },
    {
        name: "nightmare_shed_skin_bad_dreams_fast",
        nightmare: true,
        targetAbility: "Shed Skin",
        sourceAbility: "Bad Dreams"
    },
    {
        name: "nightmare_shed_skin_bad_dreams_slow",
        nightmare: true,
        targetAbility: "Shed Skin",
        sourceAbility: "Bad Dreams",
        targetFast: true
    },
    {
        name: "nightmare_shed_skin_bad_dreams_tr",
        nightmare: true,
        targetAbility: "Shed Skin",
        sourceAbility: "Bad Dreams",
        trickRoom: true
    }
];

function member(id, species, hp, ability, status) {
    return {
        memberId: id,
        species,
        currentHP: hp,
        maxHP: hp,
        baseMaxHP: hp,
        ability,
        abilitySuppressed: false,
        active: true,
        activeTurns: 1,
        fainted: false,
        status,
        toxicCounter: 0,
        sleepState: status === "slp"
            ? {remaining: 4}
            : null,
        volatiles: {},
        boosts: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 0
        },
        config: {
            curHP: hp,
            ability,
            status
        }
    };
}

function metadata(events) {
    return Object.fromEntries(
        events.map(event => [
            event.id,
            {
                priority: 0,
                effectOrder: 0
            }
        ])
    );
}

function makeInput(scenario, targetSide) {
    const sourceSide = targetSide === "own"
        ? "enemy"
        : "own";

    const target = member(
        targetSide + "-1",
        "Blastoise",
        154,
        scenario.targetAbility || "Torrent",
        scenario.nightmare ? "slp" : ""
    );

    const source = member(
        sourceSide + "-1",
        "Gengar",
        135,
        scenario.sourceAbility || "Levitate",
        ""
    );

    target.abilitySuppressed =
        scenario.suppressed === true;

    if (scenario.nightmare) {
        target.volatiles.nightmare = {
            active: true
        };
    }

    if (scenario.curse) {
        target.volatiles.curse = {
            active: true
        };
    }

    const state = {
        [targetSide]: target,
        [sourceSide]: source,
        field: {}
    };

    const ability =
        collectAbilityResidualEvents(state);

    const volatile =
        collectVolatileDamageEvents(state);

    assert.equal(ability.status, "evaluated");
    assert.equal(volatile.status, "evaluated");

    const targetSpeed = scenario.tie
        ? 100
        : scenario.targetFast ? 120 : 80;

    const sourceSpeed = scenario.tie
        ? 100
        : scenario.targetFast ? 80 : 120;

    return {
        state,
        ownBench: 1,
        enemyBench: 1,
        baseEvents: [],
        abilityMetadata: metadata(ability.events),
        volatileMetadata: metadata(volatile.events),
        speeds: {
            [targetSide]: targetSpeed,
            [sourceSide]: sourceSpeed
        },
        trickRoom: scenario.trickRoom === true,
        speedEvidenceConfirmed: true,
        handlerMetadataConfirmed: true,
        coverageConfirmed: true,
        maxBranches: 4096
    };
}

function noBaseEvent(input) {
    throw new Error(
        "Unexpected base event: " + input.event.id
    );
}

function evaluate(input) {
    const original = structuredClone(input);

    const result =
        evaluateVolatileDamageIntegration(
            input,
            noBaseEvent
        );

    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    assert.deepEqual(input, original);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);

    const sum = result.outcomes.reduce(
        (total, outcome) =>
            total + outcome.probability,
        0
    );

    assert.ok(Math.abs(sum - 1) < 1e-9);

    return result;
}

function observedState(summary) {
    return {
        targetHP: summary.targetHP,
        sourceHP: summary.sourceHP,
        targetStatus: summary.targetStatus,
        nightmare: summary.nightmare,
        curse: summary.curse,
        winner: summary.winner
    };
}

function predictedState(outcome, targetSide) {
    const sourceSide = targetSide === "own"
        ? "enemy"
        : "own";

    const target = outcome.state[targetSide];
    const source = outcome.state[sourceSide];

    let winner = outcome.classification;

    if (winner === "win") {
        winner = targetSide === "own"
            ? "target"
            : "source";
    } else if (winner === "loss") {
        winner = targetSide === "own"
            ? "source"
            : "target";
    }

    return {
        targetHP: target.currentHP,
        sourceHP: source.currentHP,
        targetStatus: target.status,
        nightmare:
            target.volatiles?.nightmare?.active === true,
        curse:
            target.volatiles?.curse?.active === true,
        winner
    };
}

function stateKey(state) {
    return JSON.stringify(state);
}

function observedDamageOrder(summary) {
    return summary.events
        .filter(event =>
            event.kind === "-damage"
        )
        .map(event => {
            const cause = String(event.cause);

            if (cause.includes("Nightmare")) {
                return "nightmare";
            }

            if (cause.includes("Curse")) {
                return "curse";
            }

            if (cause.includes("Bad Dreams")) {
                return "bad_dreams";
            }

            throw new Error(
                "Unexpected reference damage: " + cause
            );
        });
}

function predictedDamageOrder(outcome, targetSide) {
    const order = [];

    for (const event of outcome.events) {
        if (event.resolverInvoked === false) {
            assert.equal(
                event.reason,
                "target_already_fainted",
                "Unexpected skipped event reason"
            );

            assert.equal(
                outcome.state[event.side].currentHP,
                0,
                "Skipped target must be fainted"
            );

            continue;
        }

        assert.ok(
            event.beforeHP &&
            event.afterHP &&
            Number.isFinite(event.beforeHP[targetSide]) &&
            Number.isFinite(event.afterHP[targetSide]),
            "Executed event missing HP evidence"
        );

        if (
            event.beforeHP[targetSide] <=
            event.afterHP[targetSide]
        ) {
            continue;
        }

        if (event.id.startsWith("nightmare")) {
            order.push("nightmare");
        } else if (event.id.startsWith("curse")) {
            order.push("curse");
        } else if (event.id.startsWith("bad_dreams")) {
            order.push("bad_dreams");
        } else {
            throw new Error(
                "Unexpected predicted damage: " + event.id
            );
        }
    }

    return order;
}

function observedKey(summary) {
    return JSON.stringify({
        state: observedState(summary),
        damageOrder: observedDamageOrder(summary)
    });
}

function predictedKey(outcome, targetSide) {
    return JSON.stringify({
        state: predictedState(outcome, targetSide),
        damageOrder: predictedDamageOrder(
            outcome,
            targetSide
        )
    });
}

const failures = [];
const groups = [];

let matchedObservations = 0;
let matchedVariants = 0;
let totalVariants = 0;
let totalObservations = 0;
let orientationChecks = 0;
let probabilityChecks = 0;
let deterministicChecks = 0;

for (const scenario of SCENARIOS) {
    const group = reference.observations.find(
        row => row.scenario === scenario.name
    );

    assert.ok(
        group,
        "Missing reference: " + scenario.name
    );

    const expectedObservations = group.variants.reduce(
        (sum, variant) => sum + variant.count,
        0
    );

    assert.equal(expectedObservations, 32);

    totalObservations += expectedObservations;
    totalVariants += group.variants.length;

    try {
        const observed = new Set(
            group.variants.map(variant =>
                observedKey(variant.summary)
            )
        );

        const predictions = [];

        for (const targetSide of ["own", "enemy"]) {
            const input = makeInput(
                scenario,
                targetSide
            );

            const first = evaluate(input);
            const second = evaluate(input);

            assert.deepEqual(first, second);

            deterministicChecks++;

            const predicted = new Map();

            for (const outcome of first.outcomes) {
                const key = predictedKey(
                    outcome,
                    targetSide
                );

                predicted.set(
                    key,
                    (predicted.get(key) || 0) +
                        outcome.probability
                );
            }

            for (const key of observed) {
                assert.ok(
                    predicted.has(key),
                    "Observed outcome missing: " + key
                );
            }

            for (const key of predicted.keys()) {
                assert.ok(
                    observed.has(key),
                    "Unobserved predicted outcome: " + key
                );
            }

            const cureProbability =
                first.outcomes
                    .filter(outcome =>
                        outcome.state[targetSide].status === ""
                    )
                    .reduce(
                        (sum, outcome) =>
                            sum + outcome.probability,
                        0
                    );

            const expectedCure =
                scenario.targetAbility === "Shed Skin"
                    ? 0.33
                    : scenario.nightmare ? 0 : 1;

            assert.ok(
                Math.abs(
                    cureProbability - expectedCure
                ) < 1e-9
            );

            probabilityChecks++;
            orientationChecks++;

            predictions.push(
                [...predicted.entries()].sort(
                    (a,b) => a[0].localeCompare(b[0])
                )
            );
        }

        assert.deepEqual(
            predictions[0],
            predictions[1]
        );

        matchedVariants += group.variants.length;
        matchedObservations += expectedObservations;

        groups.push({
            scenario: scenario.name,
            observations: expectedObservations,
            variants: group.variants.length,
            passed: true
        });
    } catch (error) {
        failures.push({
            scenario: scenario.name,
            error: error.message
        });

        groups.push({
            scenario: scenario.name,
            passed: false
        });
    }
}

/*
 * Additional controlled boundary tests.
 *
 * These are AI integration assertions, not additional
 * Showdown reference observations.
 */

let boundaryPassed = 0;
let boundaryTotal = 0;

function boundary(name, callback) {
    boundaryTotal++;

    try {
        callback();
        boundaryPassed++;
    } catch (error) {
        failures.push({
            scenario: name,
            error: error.message
        });
    }
}

function setHP(pokemon, hp) {
    pokemon.currentHP = hp;
    pokemon.config.curHP = hp;
    pokemon.fainted = hp === 0;
}

for (const targetSide of ["own", "enemy"]) {
    const sourceSide = targetSide === "own"
        ? "enemy"
        : "own";

    for (const bench of [0, 1, 2]) {
        for (const hp of [1, 38, 39, 76, 77]) {
            boundary(
                "lethal_" + targetSide + "_" +
                bench + "_" + hp,
                () => {
                    const input = makeInput({
                        nightmare: true,
                        curse: true
                    }, targetSide);

                    setHP(input.state[targetSide], hp);

                    if (targetSide === "own") {
                        input.ownBench = bench;
                    } else {
                        input.enemyBench = bench;
                    }

                    const result = evaluate(input);

                    assert.equal(
                        result.outcomes.length,
                        1
                    );

                    const outcome = result.outcomes[0];
                    const target = outcome.state[targetSide];

                    assert.equal(
                        target.currentHP,
                        Math.max(0, hp - 76)
                    );

                    if (hp <= 76) {
                        assert.equal(
                            Boolean(
                                target.volatiles.nightmare
                            ),
                            false
                        );

                        assert.equal(
                            Boolean(
                                target.volatiles.curse
                            ),
                            false
                        );

                        assert.equal(
                            outcome.classification,
                            bench > 0
                                ? "ongoing"
                                : targetSide === "own"
                                    ? "loss"
                                    : "win"
                        );
                    }

                    const damageOrder =
                        predictedDamageOrder(
                            outcome,
                            targetSide
                        );

                    assert.deepEqual(
                        damageOrder,
                        hp <= 38
                            ? ["nightmare"]
                            : ["nightmare", "curse"]
                    );
                }
            );
        }
    }

    for (const mode of [
        "target_fast",
        "source_fast",
        "tie",
        "trick_room"
    ]) {
        boundary(
            "mutual_lethal_" + targetSide + "_" + mode,
            () => {
                const input = makeInput({
                    curse: true,
                    targetFast: mode === "target_fast",
                    tie: mode === "tie",
                    trickRoom: mode === "trick_room"
                }, targetSide);

                input.state[sourceSide].volatiles.curse = {
                    active: true
                };

                setHP(input.state[targetSide], 38);
                setHP(input.state[sourceSide], 33);

                input.ownBench = 0;
                input.enemyBench = 0;

                input.volatileMetadata = metadata(
                    collectVolatileDamageEvents(
                        input.state
                    ).events
                );

                const result = evaluate(input);

                assert.equal(result.drawChance, 0);

                for (const outcome of result.outcomes) {
                    const dead = ["own", "enemy"].filter(
                        side =>
                            outcome.state[side].currentHP === 0
                    );

                    assert.equal(dead.length, 1);
                }

                if (mode === "tie") {
                    assert.ok(
                        Math.abs(result.winChance - 0.5) < 1e-9
                    );

                    assert.ok(
                        Math.abs(result.lossChance - 0.5) < 1e-9
                    );
                } else {
                    const firstSide =
                        mode === "source_fast"
                            ? sourceSide
                            : targetSide;

                    assert.equal(
                        result.outcomes[0]
                            .state[firstSide].currentHP,
                        0
                    );
                }
            }
        );
    }
}

console.log(JSON.stringify({
    scenarios: SCENARIOS.length,
    matchedScenarios:
        groups.filter(group => group.passed).length,
    totalObservations,
    matchedObservations,
    totalVariants,
    matchedVariants,
    orientationChecks,
    probabilityChecks,
    deterministicChecks,
    boundaryPassed,
    boundaryTotal,
    groups,
    failures,
    passed:
        failures.length === 0 &&
        matchedObservations === totalObservations &&
        matchedVariants === totalVariants &&
        boundaryPassed === boundaryTotal
}));

assertPersistent.equal(
    failures.length,
    0,
    JSON.stringify(failures.slice(0, 5))
);

assertPersistent.equal(
    matchedObservations,
    512
);

assertPersistent.equal(
    matchedVariants,
    21
);

assertPersistent.equal(
    orientationChecks,
    32
);

assertPersistent.equal(
    probabilityChecks,
    32
);

assertPersistent.equal(
    deterministicChecks,
    32
);

assertPersistent.equal(
    boundaryPassed,
    38
);

assertPersistent.equal(
    boundaryPassed,
    boundaryTotal
);

console.log(JSON.stringify({
    persistentReference: true,
    liveGenerated: 2688,
    comparedObservations: matchedObservations,
    matchedVariants,
    boundaryPassed,
    normalizedReproducibility: true,
    normalizationGuards: 2,
    passed: true
}));
