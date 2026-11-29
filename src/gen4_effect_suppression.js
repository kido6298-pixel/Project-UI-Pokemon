'use strict';

const IGNORE_KLUTZ_ITEMS=new Set([
    'machobrace',
    'powerweight',
    'powerbracer',
    'powerbelt',
    'powerlens',
    'powerband',
    'poweranklet'
]);

function toID(value){
    return String(value ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function resolveGen4Effects({
    ability='',
    item='',
    embargo=false,
    gastroacid=false
}={}){
    for(const flag of [embargo,gastroacid]){
        if(typeof flag!=='boolean'){
            throw new Error('Invalid suppression flag');
        }
    }

    const originalAbility=toID(ability);
    const originalItem=toID(item);

    const effectiveAbility=
        gastroacid ? '' : originalAbility;

    const ignoringItem=
        embargo ||
        (
            effectiveAbility==='klutz' &&
            !IGNORE_KLUTZ_ITEMS.has(originalItem)
        );

    return {
        ability:effectiveAbility,
        item:ignoringItem ? '' : originalItem,
        heldItem:originalItem,
        ignoringAbility:gastroacid,
        ignoringItem
    };
}

module.exports={resolveGen4Effects};
