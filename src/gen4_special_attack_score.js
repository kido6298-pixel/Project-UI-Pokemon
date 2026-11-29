"use strict";

const {
    predictSpecialAttackTurn
}=require("./gen4_special_attack_turn");

const {
    scoreAttackPrediction
}=require("./strategic_attack_score");

const {
    DEFAULT_WEIGHTS,
    validateWeights,
    evaluateOutcomeDistribution
}=require("./strategic_action_score");

const FLAGS=Object.freeze({
    diagnosticOnly:true,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false
});

function isObject(value){
    return value!==null &&
        typeof value==="object" &&
        !Array.isArray(value);
}

function rejectOverrides(input){
    for(const key of [
        "calculations",
        "effectiveSpeeds",
        "firstChance",
        "ownRolls",
        "enemyRolls",
        "prediction",
        "score",
        "components",
        "outcomes"
    ]){
        if(Object.hasOwn(input,key)){
            throw new Error(
                `External evaluation override: ${key}`
            );
        }
    }
}

function evaluateSpecialAttack(input){
    if(!isObject(input)){
        throw new TypeError("Invalid attack input");
    }

    rejectOverrides(input);

    const {
        weights=DEFAULT_WEIGHTS,
        ...options
    }=structuredClone(input);

    validateWeights(weights);

    const prediction=predictSpecialAttackTurn(options);

    if(prediction.status==="held"){
        return {
            status:"held",
            reason:prediction.reason,
            prediction,
            score:null,
            ...FLAGS
        };
    }

    if(
        prediction.status!=="evaluated" ||
        prediction.turnOutcomeCalculated!==true ||
        prediction.executionAuthorized!==false ||
        prediction.formalEvidenceAuthorized!==false
    ){
        throw new Error("Invalid turn prediction");
    }

    const scored=scoreAttackPrediction(
        prediction,
        weights
    );

    if(!Number.isFinite(scored.score)){
        throw new Error("Invalid attack score");
    }

    return {
        ...scored,
        status:"evaluated",
        ownMove:prediction.ownMove,
        enemyMove:prediction.enemyMove,
        firstChance:prediction.order.firstChance,
        attackCombination:prediction.attackCombination,
        residualMode:prediction.residualMode,
        mechanicsCoverage:"conditional_attack_exchange",
        prediction,
        ...FLAGS
    };
}

function validateScenarios(scenarios){
    if(
        !Array.isArray(scenarios) ||
        scenarios.length<1 ||
        scenarios.length>64
    ){
        throw new Error("Invalid scenario count");
    }

    let sum=0;

    const allowed=[
        "probability",
        "enemy",
        "enemyMove",
        "attackField",
        "defenseField",
        "ownSpeedContext",
        "enemySpeedContext",
        "ownActivation",
        "enemyActivation",
        "trickRoom",
        "residualContext"
    ];

    for(const scenario of scenarios){
        if(!isObject(scenario)){
            throw new TypeError("Invalid scenario");
        }

        for(const key of Object.keys(scenario)){
            if(!allowed.includes(key)){
                throw new Error(
                    `Unsupported scenario field: ${key}`
                );
            }
        }

        const p=scenario.probability;

        if(
            !Number.isFinite(p) ||
            p<0 ||
            p>1
        ){
            throw new Error(
                "Invalid scenario probability"
            );
        }

        if(
            !isObject(scenario.enemy) ||
            typeof scenario.enemyMove!=="string" ||
            !scenario.enemyMove.trim()
        ){
            throw new Error("Invalid enemy scenario");
        }

        sum+=p;
    }

    if(Math.abs(sum-1)>1e-9){
        throw new Error("Invalid scenario probability sum");
    }

    return sum;
}

function evaluateSpecialAttackScenarios(input){
    if(!isObject(input)){
        throw new TypeError("Invalid scenario input");
    }

    rejectOverrides(input);

    const allowed=[
        "own","ownMove","scenarios","weights"
    ];

    for(const key of Object.keys(input)){
        if(!allowed.includes(key)){
            throw new Error(
                `Unsupported scenario input: ${key}`
            );
        }
    }

    const {
        own,
        ownMove,
        scenarios,
        weights=DEFAULT_WEIGHTS
    }=structuredClone(input);

    validateWeights(weights);

    const sum=validateScenarios(scenarios);
    const evaluated=[];

    for(const scenario of scenarios){
        const {probability,...options}=scenario;

        if(probability===0){
            continue;
        }

        const result=evaluateSpecialAttack({
            own,
            ownMove,
            ...options,
            weights
        });

        evaluated.push({
            probability:probability/sum,
            result
        });
    }

    const held=evaluated.filter(
        item=>item.result.status!=="evaluated"
    );

    if(held.length>0){
        return {
            status:"held",
            reason:"incomplete_scenario_evaluation",
            score:null,
            scenarioCount:evaluated.length,
            heldScenarioCount:held.length,
            scenarios:evaluated,
            scenarioSource:"caller_supplied",
            ...FLAGS
        };
    }

    const scored=evaluateOutcomeDistribution(
        evaluated.map(item=>({
            probability:item.probability,
            components:item.result.components
        })),
        weights
    );

    const metrics={};

    for(const key of [
        "expectedOwnHP",
        "expectedEnemyHP",
        "expectedOwnHPLoss",
        "expectedEnemyHPLoss",
        "ownKOChance",
        "enemyKOChance",
        "firstChance"
    ]){
        metrics[key]=evaluated.reduce(
            (total,item)=>{
                const value=item.result[key];

                if(!Number.isFinite(value)){
                    throw new Error(
                        `Invalid scenario metric: ${key}`
                    );
                }

                return total+item.probability*value;
            },
            0
        );
    }

    const weightedScore=evaluated.reduce(
        (total,item)=>
            total+item.probability*item.result.score,
        0
    );

    if(Math.abs(weightedScore-scored.score)>1e-9){
        throw new Error("Weighted score mismatch");
    }

    return {
        ...scored,
        ...metrics,
        status:"evaluated",
        ownMove,
        scenarioCount:evaluated.length,
        heldScenarioCount:0,
        scenarios:evaluated,
        scenarioSource:"caller_supplied",
        mechanicsCoverage:"conditional_attack_exchange",
        ...FLAGS
    };
}

module.exports=Object.freeze({
    evaluateSpecialAttack,
    evaluateSpecialAttackScenarios
});
