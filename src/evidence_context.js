const { BattleState } = require('./battle_state');
const { BattleEvidence } = require('./battle_evidence');
const { buildOwnConfig } = require('./pokemon_config');
const {
    HistoricalStateTimeline
} = require('./gen4_historical_damage_context');

class EvidenceContext {
    constructor(side, {historicalTracking=false}={}) {
        if(typeof historicalTracking!=='boolean'){
            throw new TypeError('Invalid historical tracking flag');
        }

        this.historicalTracking=historicalTracking;
        this.observationSequence=0;
        this.historicalTimelines=new Map();
        this.historicalStatusKnown=new Set();
        this.side = side;
        this.state = new BattleState(side);
        this.observer = new BattleEvidence(side);
        this.contexts = new Map();
        this.events = [];
        this.missing = 0;
    }

    historicalKey(ident){
        if(typeof ident!=='string'||
           !/^p[12][a-z]?: /.test(ident)||
           ident.slice(0,2)!==this.state.opponent){
            return null;
        }

        return ident.replace(/^p[12][a-z]?: /,'');
    }

    recordHistoricalState(ident,source){
        if(!this.historicalTracking){
            return null;
        }

        const key=this.historicalKey(ident);

        if(key===null){
            return null;
        }

        const observed=
            this.state.pokemon[this.state.opponent][key];

        if(!observed){
            return null;
        }

        let timeline=this.historicalTimelines.get(key);

        if(!timeline){
            timeline=new HistoricalStateTimeline();
            this.historicalTimelines.set(key,timeline);
        }

        const state=structuredClone(observed);

        // Distinguish unknown status from confirmed
        // absence of status without changing BattleState.
        if(state.status===null&&
           this.historicalStatusKnown.has(key)){
            state.status='';
        }

        return timeline.append({
            sequence:++this.observationSequence,
            turn:this.state.turn,
            observed:state,
            source
        });
    }

    getHistoricalTimeline(ident){
        const key=this.historicalKey(ident);

        if(key===null){
            return [];
        }

        const timeline=this.historicalTimelines.get(key);

        return timeline
            ? timeline.snapshot()
            : [];
    }

    getHistoricalContinuity(ident,{
        fromSequence,
        toSequence
    }={}){
        const key=this.historicalKey(ident);
        const timeline=this.historicalTimelines.get(key);

        if(!timeline){
            return null;
        }

        // Observation logging alone cannot prove
        // complete mechanical transition coverage.
        return timeline.resolveContinuity({
            fromSequence,
            toSequence,
            itemCoverageConfirmed:false,
            abilityCoverageConfirmed:false
        });
    }

    observeHistoricalState(parts){
        if(!this.historicalTracking){
            return;
        }

        const event=parts[1];
        const key=this.historicalKey(parts[2]);

        if(key!==null){
            const hpCondition=
                ['switch','drag'].includes(event)
                    ? parts[4]
                    : ['-damage','-heal'].includes(event)
                        ? parts[3]
                        : null;

            if(typeof hpCondition==='string'&&
               /^\d+\/\d+(?:\s|$)/.test(hpCondition)){
                this.historicalStatusKnown.add(key);
            }

            if(['-status','-curestatus'].includes(event)){
                this.historicalStatusKnown.add(key);
            }
        }

        for(const name of Object.keys(
            this.state.pokemon[this.state.opponent]
        )){
            this.recordHistoricalState(
                this.state.opponent+': '+name,
                'post-event:'+String(event||'unknown')
            );
        }
    }

    updateRequest(request) {
        this.state.updateRequest(request);
    }

    findOwn(ident) {
        const name = ident.replace(/^p[12][a-z]?: /, '');

        return this.state.own.find(p =>
            p.ident.replace(/^p[12][a-z]?: /, '') === name
        );
    }

    getOwnConfig(ident) {
        const pokemon = this.findOwn(ident);

        if (!pokemon) return null;

        const name = ident.replace(/^p[12][a-z]?: /, '');

        const observed =
            this.state.pokemon[this.side][name] || {};

        const hp = this.observer.hp.get(ident);

        if (!hp || hp.current <= 0) return null;

        const condition =
            hp.current + '/' + hp.max +
            (observed.status ? ' ' + observed.status : '');

        const current = {
            ...pokemon,
            condition
        };

        if (observed.item != null) {
            current.item = observed.item;
        }

        if (observed.ability) {
            current.ability = observed.ability;
        }

        return buildOwnConfig(current, observed);
    }

    capture(actor, target, move) {
        const ownIdent = actor.startsWith(this.side)
            ? actor
            : target;

        const enemyIdent = actor.startsWith(this.side)
            ? target
            : actor;

        if (!ownIdent?.startsWith(this.side)) return;
        if (!enemyIdent?.startsWith(this.state.opponent)) return;

        const name = enemyIdent.replace(
            /^p[12][a-z]?: /, ''
        );

        const enemy =
            this.state.pokemon[this.state.opponent][name];

        const own = this.getOwnConfig(ownIdent);

        if (!own || !enemy) return;

        const key = JSON.stringify([
            this.observer.turn,
            actor,
            move
        ]);

        const ownName=ownIdent.replace(
            /^p[12][a-z]?: /,''
        );

        const ownObserved=
            this.state.pokemon[this.side][ownName];

        if(!ownObserved) return;

        const historical=this.recordHistoricalState(
            enemyIdent,
            'pre-move'
        );

        this.contexts.set(key, structuredClone({
            ...(historical ? {
                historical:{
                    sequence:historical.sequence,
                    snapshot:historical.snapshot,
                    itemContinuityConfirmed:false,
                    abilityContinuityConfirmed:false
                }
            } : {}),
            own,
            ownObserved,
            enemy,
            ownIdent,
            enemyIdent,
            weather: this.state.weather,
            field: this.state.field,
            sideConditions: this.state.sideConditions
        }));
    }

    observe(line) {
        const parts = line.split('|');

        if (parts[1] === 'move') {
            this.capture(
                parts[2],
                parts[4] || '',
                parts[3]
            );
        }

        this.observer.observe(line);
        this.state.observe(line);
        this.observeHistoricalState(parts);

        for (const event of this.observer.drain()) {
            const actor = ['damage', 'dealtDamage'].includes(event.type)
                ? event.attacker
                : event.ownFirst
                    ? event.own
                    : event.enemy;

            const move = ['damage', 'dealtDamage'].includes(event.type)
                ? event.move
                : event.ownFirst
                    ? event.ownMove
                    : event.enemyMove;

            const key = JSON.stringify([
                event.turn,
                actor,
                move
            ]);

            const context = this.contexts.get(key);

            if (!context) {
                this.missing++;
                continue;
            }

            this.events.push({
                ...event,
                context: structuredClone(context)
            });
        }

        if (parts[1] === 'turn') {
            this.contexts.clear();
        }
    }

    drain() {
        const events = this.events;
        this.events = [];
        return events;
    }
}

module.exports = { EvidenceContext };

