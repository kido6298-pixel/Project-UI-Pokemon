const { Dex } = require('pokemon-showdown');
const { EnemyBelief } = require('./enemy_belief');
const { EvidenceContext } = require('./evidence_context');
const {
    buildLiveHistoricalInput
}=require('./gen4_live_historical_input');
const { isSimpleAttack } = require('./move_candidates');

const dex = Dex.mod('gen4');

class LiveEnemyInference {
    constructor(side,{
        orderMechanics='gen4-observed',
        historicalTracking=false,
        maxHistoricalReplayEvaluations=20000
    }={}) {
        if(!['legacy','gen4-observed'].includes(orderMechanics)){
            throw new Error('Invalid live order mechanics');
        }

        if(typeof historicalTracking!=='boolean'){
            throw new Error(
                'Invalid live historical tracking flag'
            );
        }

        if(
            !Number.isSafeInteger(
                maxHistoricalReplayEvaluations
            ) ||
            maxHistoricalReplayEvaluations<1
        ){
            throw new Error(
                'Invalid live historical replay budget'
            );
        }

        this.historicalTracking=historicalTracking;
        this.maxHistoricalReplayEvaluations=
            maxHistoricalReplayEvaluations;

        this.orderMechanics=orderMechanics;
        this.side = side;
        this.context = new EvidenceContext(
            side,
            {historicalTracking}
        );
        this.belief = new EnemyBelief({
            maxHistoricalReplayEvaluations
        });

        this.stats = {
            damageAccepted: 0,
            historicalDamageStored: 0,
            historicalDamageDeferred: 0,
            historicalDamageSkipped: 0,
            historicalDealtDamageStored: 0,
            historicalDealtDamageDeferred: 0,
            historicalDealtDamageSkipped: 0,
            dealtDamageAccepted: 0,
            orderAccepted: 0,
            orderDeferred: 0,
            duplicates: 0,
            skipped: 0,
            contradictions: 0,
            errors: 0
        };

        this.lastError = null;
        this.keys = new Set();
        this.confirmedItems = new Map();
    }

    updateRequest(request) {
        this.context.updateRequest(request);
    }

    observe(line) {
        this.context.observe(line);

        const parts = line.split('|');
        const type=parts[1];
        const key=parts[2];

        const itemEvent=[
            '-item','-enditem','-damage','-heal'
        ].includes(type);

        if(itemEvent &&
           key?.startsWith(this.context.state.opponent)){

            const name=key.replace(
                /^p[12][a-z]?: /,''
            );

            const enemy=this.context.state.pokemon[
                this.context.state.opponent
            ][name];

            if(enemy && typeof enemy.item==='string'){
                this.confirmedItems.set(key,enemy.item);
            }

            const lifeOrbRecoil=
                type==='-damage' &&
                parts.includes('[from] item: Life Orb') &&
                !parts.some(x=>x.startsWith('[of]'));

            if(enemy && lifeOrbRecoil){
                this.belief.update(key,{
                    ...enemy,
                    item:'Life Orb'
                });

                this.keys.add(key);
            }
        }

        for (const event of this.context.drain()) {
            try {
                this.process(event);
            } catch (error) {
                this.stats.errors++;
                this.lastError = error.message;
            }
        }
    }

    process(event) {
        if (event.type === 'dealtDamage') {
            return this.processDealtDamage(event);
        }
        const context = event.context;
        const key = context.enemyIdent;

        const enemyMove = event.type === 'damage'
            ? event.move
            : event.enemyMove;

        const move = dex.moves.get(enemyMove);

        if (!move.exists) {
            this.stats.skipped++;
            return;
        }

        if(
            event.type==='damage' &&
            this.historicalTracking
        ){
            return this.processHistoricalReceivedDamage(
                event,move
            );
        }

        const observed = {
            ...context.enemy,
            item: context.enemy.item ?? null,
            moves: [...new Set([
                ...(context.enemy.moves || []),
                enemyMove
            ])]
        };

        this.belief.update(key, observed);
        this.keys.add(key);

        const before = this.belief.get(key);

        let accepted = false;

        if (event.type === 'damage') {
            if (!isSimpleAttack(move)) {
                this.stats.skipped++;
                return;
            }

            const weatherMap = {
                RainDance: 'Rain',
                SunnyDay: 'Sun',
                Sandstorm: 'Sand',
                Hail: 'Hail'
            };

            const conditions =
                context.sideConditions[this.side] || {};

            const hasCondition = name =>
                !!(
                    conditions[name] ||
                    conditions['move: ' + name]
                );

            const field = {
                defenderSide: {
                    isReflect: hasCondition('Reflect'),
                    isLightScreen: hasCondition('Light Screen')
                }
            };

            const weather = weatherMap[context.weather];

            if (weather) field.weather = weather;

            accepted = this.belief.addEvidence(
                key,
                'damage',
                {
                    own: context.own,
                    enemyMove,
                    observedDamage: event.damage,
                    field,
                    tolerance: 0,
                    reliability: 0.90
                },
                event.id
            );

            if (accepted) {
                this.stats.damageAccepted++;
            }
        } else if (event.type === 'order') {
            const ownMove = dex.moves.get(
                event.ownMove
            );

            if(this.orderMechanics==='gen4-observed'){
                const {
                    buildLiveOrderInput
                }=require('./gen4_live_order_input');

                const input=buildLiveOrderInput({
                    event,
                    side:this.side,
                    ownMove,
                    enemyMove:move
                });

                if(!input){
                    this.stats.skipped++;
                    return;
                }

                const stored=this.belief.addEvidence(
                    key,'order',input,event.id
                );

                if(!stored){
                    this.stats.duplicates++;
                    return;
                }

                const result=this.belief.get(key);

                const deferred=result.deferredDetails.some(
                    d=>d.type==='order' &&
                       d.eventId===event.id
                );

                if(deferred){
                    this.stats.orderDeferred++;
                }else{
                    throw new Error(
                        'Unverified live order was not deferred'
                    );
                }

                return;
            }

            if (!ownMove.exists ||
                ownMove.priority !== move.priority) {
                this.stats.skipped++;
                return;
            }

            if (context.weather) {
                this.stats.skipped++;
                return;
            }

            const trickRoom = Object.keys(
                context.field || {}
            ).some(
                name => name.toLowerCase()
                    .includes('trick room')
            );

            accepted = this.belief.addEvidence(
                key,
                'order',
                {
                    own: context.own,
                    ownFirst: event.ownFirst,
                    ownPriority: ownMove.priority,
                    enemyPriority: move.priority,
                    trickRoom,
                    reliability: 0.90
                },
                event.id
            );

            if (accepted) {
                this.stats.orderAccepted++;
            }
        }

        if (!accepted) {
            this.stats.duplicates++;
        }

        const after = this.belief.get(key);

        this.stats.contradictions += Math.max(
            0,
            after.contradictions -
            before.contradictions
        );
    }

    processHistoricalReceivedDamage(event,move){
        return this.processHistoricalDamage(
            event,move,'damage'
        );
    }

    processHistoricalDealtDamage(event,move){
        return this.processHistoricalDamage(
            event,move,'dealtDamage'
        );
    }

    processHistoricalDamage(event,move,type){

        if(
            !this.historicalTracking ||
            !['damage','dealtDamage'].includes(type) ||
            event.type!==type
        ){
            this.stats.skipped++;
            return;
        }

        const received=type==='damage';

        const prefix=received
            ? 'historicalDamage'
            : 'historicalDealtDamage';

        const storedKey=prefix+'Stored';
        const deferredKey=prefix+'Deferred';
        const skippedKey=prefix+'Skipped';

        if(!isSimpleAttack(move)){
            this.stats.skipped++;
            this.stats[skippedKey]++;
            return;
        }

        const input=buildLiveHistoricalInput({
            event
        });

        if(!input){
            this.stats.skipped++;
            this.stats[skippedKey]++;
            return;
        }

        // This live route is diagnostic-only.
        // Never promote incomplete observations.
        if(
            input.diagnosticOnly!==true ||
            input.options.completeContext!==false ||
            input.options.candidateCoverageConfirmed!==false ||
            input.options.itemContinuityConfirmed!==false ||
            input.options.abilityContinuityConfirmed!==false
        ){
            throw new Error(
                'Unsafe historical damage input'
            );
        }

        const context=event.context;
        const key=context.enemyIdent;

        const existing=this.belief.records.get(key);

        if(existing?.evidence.some(
            evidence=>
                evidence.type===input.type &&
                evidence.eventId===input.eventId
        )){
            this.stats.duplicates++;
            return;
        }

        // Initialize only when necessary.
        // Do not overwrite an existing current belief
        // with a pre-move historical observation.
        if(!existing){

            this.belief.update(key,{
                ...context.enemy,
                item:context.enemy.item ?? null,
                moves:[...new Set([
                    ...(context.enemy.moves||[]),
                    ...(received?[event.move]:[])
                ])]
            });
        }

        this.keys.add(key);

        const before=this.belief.get(key);

        const stored=this.belief.addEvidence(
            key,
            input.type,
            input.options,
            input.eventId
        );

        if(!stored){
            this.stats.duplicates++;
            return;
        }

        const after=this.belief.get(key);

        const deferred=after.deferredDetails.some(
            detail=>
                detail.type===input.type &&
                detail.eventId===input.eventId
        );

        if(!deferred){
            throw new Error(
                'Unverified historical damage was not deferred'
            );
        }

        this.stats[storedKey]++;
        this.stats[deferredKey]++;

        this.stats.contradictions+=Math.max(
            0,
            after.contradictions-
            before.contradictions
        );
    }

    processDealtDamage(event) {
        const context = event.context;
        const key = context.enemyIdent;
        const move = dex.moves.get(event.move);

        if(this.historicalTracking){
            return this.processHistoricalDealtDamage(
                event,move
            );
        }

        if (
            !isSimpleAttack(move) ||
            event.maxHP !== 100
        ) {
            this.stats.skipped++;
            return;
        }

        const observed = {
            ...context.enemy,
            item: context.enemy.item ?? null
        };

        this.belief.update(key, observed);
        this.keys.add(key);

        const before = this.belief.get(key);

        const conditions =
            context.sideConditions[
                this.context.state.opponent
            ] || {};

        const hasCondition = name =>
            !!(
                conditions[name] ||
                conditions['move: ' + name]
            );

        const field = {
            defenderSide: {
                isReflect: hasCondition('Reflect'),
                isLightScreen: hasCondition('Light Screen')
            }
        };

        const weatherMap = {
            RainDance: 'Rain',
            SunnyDay: 'Sun',
            Sandstorm: 'Sand',
            Hail: 'Hail'
        };

        const weather = weatherMap[context.weather];

        if (weather) field.weather = weather;

        const accepted = this.belief.addEvidence(
            key,
            'dealtDamage',
            {
                own: context.own,
                ownMove: event.move,
                before: event.beforeHP,
                after: event.afterHP,
                field,
                reliability: 0.90
            },
            event.id
        );

        if (accepted) {
            this.stats.dealtDamageAccepted++;
        } else {
            this.stats.duplicates++;
        }

        const after = this.belief.get(key);

        this.stats.contradictions += Math.max(
            0,
            after.contradictions -
            before.contradictions
        );
    }

    snapshot() {
        return [...this.keys].map(key => ({
            key,
            ...this.belief.get(key)
        }));
    }
}

module.exports = { LiveEnemyInference };




