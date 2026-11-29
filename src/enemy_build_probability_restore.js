function restoreBuildProbabilities(groups) {
    return groups.flatMap(g => {
        const total = g.members.reduce((s,b)=>s+b.probability,0);
        if (!Number.isFinite(total) || total<=0 ||
            !Number.isFinite(g.probability) || g.probability<0)
            throw new Error('Invalid probability');
        return g.members.map(b=>({
            ...b,
            probability:g.probability*(b.probability/total)
        }));
    });
}

module.exports = {restoreBuildProbabilities};
