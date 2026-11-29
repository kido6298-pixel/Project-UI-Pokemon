'use strict';

const {hiddenPower} = require('./enemy_hidden_power');

function resolveHiddenPowerMove({
    attacker,
    move,
    moveOptions = {}
}) {
    if (typeof move !== 'string') {
        throw new TypeError('Invalid move name');
    }

    const match = /^Hidden Power(?: ([A-Za-z]+))?$/i.exec(move);

    if (!match) {
        return {
            move,
            moveOptions,
            hiddenPower:null,
            compatible:true
        };
    }

    const hp = hiddenPower(attacker.ivs || {});

    const compatible = !match[1] ||
        match[1].toLowerCase() === hp.type.toLowerCase();

    return {
        move:'Hidden Power ' + hp.type,
        moveOptions:{
            ...moveOptions,
            overrides:{
                ...moveOptions.overrides,
                type:hp.type,
                basePower:hp.power
            }
        },
        hiddenPower:hp,
        compatible
    };
}

module.exports = {resolveHiddenPowerMove};
