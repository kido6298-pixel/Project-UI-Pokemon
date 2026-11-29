# Battle Information Specification

## Version

Schema version: 1
Implementation stage: BI-003D
Generation: 4
Initial target: Level 50 singles, 6 choose 3

## Purpose

Provide a shared information layer for Dolphin and Showdown.
Reuse existing EnemyBelief and strategic agents.

## Architecture

- Python owns the information storage layer.
- SQLite persistence will be introduced in BI-004.
- Node.js receives read-only normalized information.
- Existing action ledger remains independent.
- No emulator control is authorized by this layer.

## Planned storage entities

- battles
- observations
- evidence
- events
- event_evidence
- state_checkpoints
- inference_checkpoints
- decisions

## Identity

Pokemon IDs are stable within a battle.
Species and screen position are not identity keys.
Unconfirmed enemy team slots remain unknown.

## Information certainty

CONFIRMED: verified fact with evidence.
OBSERVED: directly observed information.
INFERRED: estimated information.
UNKNOWN: unavailable or unverified information.
CONFLICT: inconsistent information requiring resolution.

Inference must not silently become confirmed information.

## HP

EXACT: current and maximum HP.
PERCENT: observed percentage, including fractional values.
RANGE: lower and upper percentage bounds.
UNKNOWN: no numeric value.

Do not reconstruct hidden opponent exact HP as fact.

## PP

Current and maximum PP are independently nullable.
Unknown PP must not be replaced by initial or maximum PP.

## Status

null means unknown.
none means observed absence of major status.
brn, par, slp, frz, psn and tox represent major status.

## Actions

Input submission, move execution, PP verification and
effect verification are independent fields.

RECONCILED in the action ledger does not imply execution.
A false verification flag does not prove the event did not occur.

## Events

Event IDs identify individual events.
Sequence is independent from the game turn.
Unknown turn numbers remain null.
Timestamps include timezone information.

## Persistence and replay requirements

Duplicate IDs with identical content must be idempotent.
Duplicate IDs with different content must be rejected.
Replay must produce deterministic state.
Evidence provenance must survive replay.
Completed battles cannot authorize further actions.

## Existing integration

Reuse BattleState, BattleEvidence, EvidenceContext,
EnemyBelief, LiveEnemyInference and strategic agents.

Existing Dolphin sessions and action ledger are not modified.


## Implemented schema scope

- Common domain types and validation
- Battle, evidence and observation records
- Deterministic Python JSON serialization
- SHA256 content hashing
- Immutable nested event and observation payloads
- Initial typed event validation
- Participant reference validation
- Exact enemy HP rejection at context validation

Context validation is mandatory before state reduction.
Schema validation alone cannot determine participant sides.

## Supported initial events

- BATTLE_STARTED
- BATTLE_ENDED
- POKEMON_OBSERVED
- HP_OBSERVED
- PP_OBSERVED
- STATUS_OBSERVED
- ACTION_SELECTED
- ACTION_SUBMITTED
- ACTION_RECONCILED
- MOVE_EXECUTED
- SWITCH
- FAINT
- ITEM_REVEALED
- ITEM_ACTIVATED
- ABILITY_REVEALED

Unsupported event types are rejected.

## Remaining implementation

- State reducer and lifecycle validation
- Conflict handling and event ordering
- Complete typed event payload coverage
- Evidence reference integrity
- SQLite persistence
- Deterministic replay
- Completed battle importer
- Enemy inference adapter
- AI integration

No emulator execution is authorized.


## BI-003 implementation status

The initial pure state reducer is implemented.

Implemented:

- Immutable battle state
- Stable participant identities
- Battle lifecycle management
- Initial appearance and switching
- HP, PP and status observation history
- Last-known observation preservation
- Observation freshness flags
- Confirmed faint tracking
- Item and ability observations
- Item activation history
- Action selection, submission and reconciliation
- Observed move execution history
- Duplicate event idempotence
- Conflicting duplicate rejection
- Strict event sequence validation
- Enemy exact HP and PP rejection
- Deterministic replay and content hashing

Event sequence is authoritative for replay order.
Wall-clock timestamps do not determine event order.

Action reconciliation does not prove move execution.
Stale observations must not be treated as current facts.
Unknown observations do not erase last-known values.

ENTER_FIELD is supported for initial appearances
and replacement after a confirmed faint.

## BI-003D validation

The integration fixture uses synthetic events.
It is not an imported Dolphin battle record.

Expected cumulative tests: 124.

## Next stage: BI-004

Implement independent SQLite persistence.

Requirements:

- Preserve the existing Dolphin action ledger.
- Store immutable events and evidence references.
- Reject conflicting duplicate event IDs.
- Use transactions for state and event updates.
- Support deterministic replay after reopening.
- Keep inference data separate from observations.
- Never authorize emulator execution.

## Remaining limitations

- Full event payload coverage is incomplete.
- Evidence references are not yet persisted or resolved.
- Rejected conflicts are not yet stored.
- Historical timestamps may require nullable occurrence times.
- Item consumption and replacement are not yet supported.
- Dynamic ability changes are not yet supported.
- Damage, weather, boosts and action-order events remain pending.
- Node.js integration remains pending.
- No actual Dolphin battle has been imported.

## BI-004: Persistent Battle Information

### 1. Implementation status

- Status: COMPLETE.
- Database schema version: 1.
- Battle information schema version: 1.
- Diagnostic export version: 1.
- Development branch: develop.
- Previous confirmed baseline: a66410a462488dc10f72793467a1895eb2020acd.
- Production battle information database has not been created.
- Existing Dolphin action ledger remains unchanged.
- No live emulator operations were performed.

### 2. Database architecture

SQLite is the authoritative persistence layer for battle information.
The action ledger remains a separate subsystem.

Implemented modules:

- battle_information/database_schema.py
- battle_information/database.py
- battle_information/store.py
- battle_information/exporter.py
- src/battle_information_reader.js

Default future production database:

    data/battle_information/battle_information.db

The database contains eight STRICT tables:

- schema_metadata
- battles
- evidence
- observations
- observation_evidence
- events
- event_evidence
- state_checkpoints

Foreign keys enforce battle ownership and evidence relationships.
Schema validation checks application ID, database version,
table definitions, indexes, metadata and STRICT table properties.

Existing unrelated databases and unsupported schema versions
must not be silently modified or migrated.

Database creation is explicit.
Read-only access must not create a missing database.

### 3. Record persistence

BattleInformationStore provides persistence for:

- BattleRecord
- EvidenceRecord
- ObservationRecord
- BattleEvent

Canonical JSON and SHA-256 hashes are used to verify record
consistency.

Indexed record fields and evidence relationships are checked
against the serialized record.

An identical record is an idempotent no-op.
The same identity with different content is rejected.

Evidence references must resolve within the same battle.

The original BattleRecord is an immutable creation record.
Current status and outcome are derived from event replay.

get_battle() returns the creation record.
get_state() returns the current reconstructed battle state.

### 4. Event persistence

Implemented interfaces:

- save_event(event)
- save_events(events)
- get_event(battle_id, event_id)
- get_events(battle_id)
- get_state(battle_id)

Events are ordered by a contiguous sequence beginning at 1.

Event IDs and sequence numbers are unique within each battle.

Existing event validation and reducer logic are reused.
Invalid transitions, sequence gaps, conflicting IDs and
unsupported event payloads are rejected.

Duplicate events remain idempotent after battle completion.

Event replay does not authorize emulator operations.

### 5. Transactions and recovery

save_bundle() supports battles, evidence, observations and events
within a single write transaction.

An error during the bundle causes the entire transaction
to roll back.

BEGIN IMMEDIATE serializes competing writers.

Recovery tests confirmed:

- Uncommitted events are removed after process termination.
- Committed events survive process termination.
- Retrying committed events does not duplicate records.
- Retrying rolled-back events is permitted.
- Concurrent identical events produce one insertion.
- Concurrent conflicting events produce one conflict.
- Uncommitted data is not visible to another reader.
- No orphan event-evidence links remain after tested crashes.

These tests cover process termination and concurrent processes.
They do not establish durability under power loss or hardware failure.

### 6. State checkpoints

Implemented interfaces:

- save_checkpoint(battle_id, sequence=None)
- get_checkpoint(battle_id, sequence=None)
- restore_state(battle_id)
- verify_checkpoints(battle_id)

Checkpoints contain:

- Battle identity
- Event sequence
- Canonical reconstructed state
- State content hash
- Hash of the ordered event-content hashes

A checkpoint is verified against replayed event history.
Corrupted checkpoints are rejected rather than overwritten.

Historical checkpoints and subsequent event replay are supported.

Current verification still replays event history.
Checkpoint-based performance optimization is deferred.

### 7. Python to Node.js interface

Python CLI:

    py -B -m battle_information.exporter --database PATH --battle-id ID

Node.js interface:

    readBattleInformation({
        databasePath,
        battleId,
        pythonExecutable
    })

Node.js invokes the Python exporter without a shell.

The exporter uses a read-only database transaction and returns
a consistent diagnostic JSON snapshot.

The snapshot contains:

- Export, database and battle schema versions
- Battle creation record
- Reconstructed battle state
- Ordered event history
- Evidence records
- Observation records
- Last event sequence
- Checkpoint count
- Safety flags

The Node.js reader validates versions, identities, event sequences,
evidence references and safety flags.

Returned JSON objects are recursively frozen.

Mandatory export flags:

    read_only: true
    execution_authorized: false
    ready_for_execution: false
    ready_for_ai: false
    export_scope: diagnostic

This is not an AI-ready input format.

Generic observation payloads may contain information that is
unsuitable for an opponent-information-restricted AI.

A separate allowlisted AI projection and privacy validation
are required before inference or strategic integration.

### 8. Full integration verification

The existing 29-event synthetic battle fixture was reused.

Verified:

- All 29 events preserved.
- Five Pokemon identities preserved.
- Same-species opposing Pokemon remain distinct.
- Final outcome LOSS.
- Previous enemy HP observation 42.5 percent preserved.
- Final enemy HP observation 31.72 percent preserved.
- Earthquake PP 15/16 preserved.
- Burn status preserved.
- Quick Claw activation preserved.
- Unexecuted action not treated as an executed move.
- All three own selected Pokemon fainted.
- Stale HP and PP observations remain marked stale.
- Three historical checkpoints verified.
- Python and Node.js exports match.
- Duplicate import does not modify the database.
- Repeated read-only exports preserve the database hash.

The own Tyranitar HP observation of 46/207 is historical,
not its current HP after fainting.

The fixture is synthetic and must not be represented as
an imported real battle.

### 9. Regression results

Python battle information tests:

- Existing schema, records and reducer: 124.
- SQLite initialization: 18.
- Record persistence: 26.
- Event persistence: 29.
- Checkpoints and atomic bundles: 24.
- Crash recovery and concurrency: 8.
- Python exporter: 16.
- Full database integration: 17.
- Total Python: 262 PASS.

Node.js:

- Battle information reader: 11 PASS.
- Gen4 mechanics: 65 PASS in BI-004G.
- Gen4 residual ordering: 19 PASS in BI-004G.

Cumulative total: 357 PASS.

The Gen4 results do not establish complete cartridge or
Pokemon Battle Revolution mechanics equivalence.

### 10. Performance measurements

Measured on the development Windows PC.

Fixture:

- Events: 29.
- Checkpoints: 3.
- Database size: 143360 bytes.
- Canonical JSON size: 24085 bytes.
- Samples per measurement: 5.

Standalone integration test:

- Python min/median/max: 40.877/42.518/43.342 ms.
- Node end-to-end min/median/max: 255.119/273.827/288.696 ms.

Full Python regression run:

- Python min/median/max: 40.498/41.418/42.603 ms.
- Node end-to-end min/median/max: 253.879/258.788/264.945 ms.

Node end-to-end measurements include Node and Python startup,
database reading, replay, validation and JSON serialization.

Database hash remained unchanged.

Long-history scalability has not been measured.

### 11. Remaining limitations

- No production database or real battle import yet.
- No database migration implementation.
- No complete independent Gen4 mechanics validation.
- No AI-ready privacy-filtered projection.
- No integration with the existing Bayesian inference engine.
- No strategy engine integration.
- No live Dolphin integration.
- Checkpoint validation still requires event replay.
- Record hashes detect consistency failures but do not provide
  cryptographic authentication against coordinated tampering.
- Evidence file contents require separate verification.
- Generic observations require typed validation before AI use.

### 12. Next development stage

BI-005: Import the previously completed Dolphin battle.

Begin with read-only inventory and source verification.

Preserve the original action ledger and existing battle artifacts.
Do not infer missing events or turns from filenames or timestamps.

Keep submitted input, executed moves, PP consumption,
move effects and reconciliation status separate.

Unknown observations must remain unknown.

Use a temporary database for initial import validation.
Production database creation requires a separate approved step.

Subsequent stages:

- BI-006: Existing Bayesian inference integration.
- BI-006V: Independent Gen4 mechanics verification.
- BI-007: Dolphin HP ranges and damage decomposition.
- BI-008: Event recognition.
- BI-009: Privacy-filtered read-only AI input.
- BI-010: Strategic integration and regression.
- BI-011: Documentation and persistence.
- BI-012: Separate offline emulator integration.

## BI-005 Historical Battle Import

### Implementation

- Imported the completed offline Dolphin battle.
- Battle outcome: LOSS, verified.
- One battle, 62 events, 31 observations, 5 evidence records.
- Nine historical actions retained.
- Seventeen unique session history entries retained.
- Three cumulative session snapshots retained.
- Seven actions linked by decision ID.
- Operations 5 and 9 have no direct session history link.
- Final action was submitted but Crunch was not executed.
- Final PP consumption remains unknown.
- Three PP transitions explicitly verified.
- One additional PP transition recorded but not explicitly verified.
- Two own-side switches verified.
- Historical actions do not fabricate missing lifecycle events.

### Observed battle facts

- Own Garchomp: 0/184 HP, fainted.
- Own Bronzong: 0/174 HP, fainted.
- Own Tyranitar: 0/207 HP, fainted.
- Enemy Garchomp: last observed HP range 0-15%.
- Enemy Tyranitar: last observed HP range 0-15%.
- Enemy Bronzong: last observed HP 31.72%, burn.
- Enemy Bronzong item: Quick Claw, user confirmed.
- Enemy Bronzong move: Gyro Ball, manually verified.
- Enemy abilities and exact HP remain unknown.
- Enemy fainting is not inferred from disappearance.
- Quick Claw activation is not normal speed evidence.
- HP differences are not automatically direct damage.
- Last observed PP is not necessarily current PP.

### Storage and compatibility

- ACTIVE_POKEMON_OBSERVED represents observed active identity,
  without inventing a switch or faint event.
- Active identity changes invalidate stale observations.
- Unknown event, observation and evidence timestamps use None
  in Python, null in JSON and empty strings in SQLite columns.
- No fabricated timestamps are used.
- Battle record creation metadata uses the completed record time.
- Event sequence is independent of timestamps and turn numbers.
- Database table definitions remain unchanged.
- Database, schema and export versions remain 1 for this
  pre-production development stage.
- Older readers may reject new events or null timestamps.
- Backward compatibility with older readers is not guaranteed.
- Existing known-timestamp records remain supported.
- Version negotiation and migration policy must be finalized
  before production deployment.

### Validation

- Real battle saved and restored using temporary SQLite.
- Checkpoints at sequences 1, 31 and 62 verified.
- Duplicate imports do not change the database.
- Python and Node diagnostic exports matched.
- SQLite integrity and foreign key checks passed.
- Original action ledger and historical sources preserved.
- Production database not created.
- No emulator operations performed.

### Limitations

- Importer currently targets the recorded completed battle.
- General-purpose multi-battle import is not implemented.
- Raw historical observations are diagnostic, not AI-safe inputs.
- No inference or execution authorization is granted.
- Local real-battle regression tests require original fixtures.
- Missing local fixtures cause those tests to be skipped.
- Source files and frame evidence are not bundled into Git.
- Independent cartridge/PBR mechanics validation remains pending.

## BI-006 Opponent Inference Requirements

### Objective

Reuse the existing Bayesian opponent inference engine.
Integrate typed battle observations without exposing hidden
opponent information or treating uncertainty as confirmed fact.

### Candidate priors

- IV 31 is the baseline candidate for competitive builds.
- IV 30 and other near-perfect IVs must remain candidates.
- Lower IVs must not be excluded without valid evidence.
- Hidden Power may require deliberate IV adjustments.
- Gen4 Hidden Power type and power constraints must be evaluated
  jointly across all six IVs.
- Minimum Speed IVs, including 0 and 1, may be intentional.
- Low Speed can support Trick Room, Gyro Ball, Payback,
  slow pivoting and weather activation strategies.
- Low Attack IVs may be intentional for special attackers.
- Candidate priors must depend on species, role and moves.
- Do not assign arbitrary calibrated probabilities without data.
- Observations must be able to override initial priors.

### Evidence and Bayesian updates

- Infer ability, item, nature, IVs, EVs and stats jointly.
- Damage likelihood must consider random rolls, critical hits,
  abilities, items, weather, status, boosts and field effects.
- Preserve HP percentage precision and HP intervals.
- Separate direct damage from residual damage and recovery.
- PP consumption does not prove hit or move effect.
- Action order must consider priority, Trick Room,
  Quick Claw and other order-changing mechanics.
- Quick Claw activation must not constrain ordinary Speed order.
- Unknown observations must not become hard exclusions.
- Avoid double-counting repeated or overlapping observations.
- Preserve evidence identity and historical battle context.
- Contradictory evidence must remain diagnosable.
- Posterior confidence must not be presented as verified fact.

### Development sequence

- BI-006A: Audit existing inference engine and interfaces.
- BI-006B: Candidate priors and competitive IV assumptions.
- BI-006C: Hidden Power candidate constraints.
- BI-006D: Slow-build and Speed-order candidate handling.
- BI-006E: Damage-based ability and item inference.
- BI-006F: Action-order evidence and exception handling.
- BI-006G: Multi-observation Bayesian updates.
- BI-006H: Accuracy, performance and contradiction tests.
- BI-006V: Independent Gen4 mechanics verification.

No live execution integration is authorized by BI-006.

<!-- BI-006B-COMPLETION -->
## BI-006B - Expanded enemy inference foundation

### Completion status

- Implementation and scoped regression validation completed.
- Final checkpoint: BI-006B-6J-10C.
- Regression tests: 26/26 PASS.
- Runtime AI integration remains pending.
- No emulator input or production database creation.

### Candidate generation

- Gen IV level-50 stat calculation and validation.
- Individual IV/EV stat candidate enumeration.
- Nature, IV, EV, ability, item and calculated-stat identities.
- Stable candidate identity independent of dynamic battle state.
- Legacy and expanded candidate generation coexist.
- Legacy estimator remains the default EnemyBelief estimator.
- Expanded estimators are explicitly injectable.
- Role-based heuristic priors use species and observed moves.
- Slow-role incentives include Trick Room, Gyro Ball and Payback.
- Low Attack IV candidates for special attackers.
- Mixed, bulky, fast and slow build templates.
- Probability normalization and candidate identity validation.

### Hidden Power inference

- Gen IV IV-parity type and power calculation.
- Explicit candidate-specific Hidden Power move type and base power.
- Typed and untyped Hidden Power observations.
- Contradictory known types are rejected.
- Adaptive exploration stages:
  - Stage 0: power 68-70.
  - Stage 1: power 65-70.
  - Stage 2: power 30-70.
- Expansion occurs on relevant Hidden Power damage contradictions.
- Ordinary move contradictions do not independently trigger expansion.
- Stage expansion is monotonic within the tracked record.
- Historical evidence is replayed after candidate regeneration.
- Adaptive estimator rebuilds evidence in a single pass per stage.

### Bayesian evidence handling

- Damage, dealt damage and action-order evidence.
- Evidence deduplication by type and event ID.
- Transactional in-memory updates.
- Invalid updates do not replace the previous valid record.
- Contradictions are recorded with evidence identifiers.
- Zero-prior candidates do not establish positive-mass compatibility.
- Historical status, boosts, known item, known ability and HP retained.
- Numeric and object HP percentage representations supported.
- Known item removal and replacement tested.
- Current battle configuration is restored after historical replay.

### Candidate compression

- Equivalent candidates grouped by calculated battle stats,
  species, level, maximum HP, current HP, item, ability,
  status, boosts and Hidden Power type/power.
- Group probability mass evaluated through a representative.
- Individual posterior probabilities restored proportionally.
- Candidate identities and original configurations preserved.
- Individual previousProbability and supported damage diagnostics
  restored.
- Contradictory compressed observations fall back to direct inference
  to preserve exact direct-updater diagnostics.
- Action-order inference remains direct.
- Compression is opt-in at the belief-engine level.
- Automatic belief-engine compression is restricted to tested
  Hidden Power contexts.
- Direct fallback is used outside the configured eligibility gate.

### Final validation

- 26 scoped JavaScript regression tests passed.
- Historical HP tests passed for both numeric and object inputs.
- Eruption reference damage: 154 at 100 percent HP,
  40 at 25 percent HP.
- Known item history test: Life Orb damage 124,
  no-item damage 96.
- Historical HP and known-item test posterior error: zero.
- Diagnostic comparison: 480 candidates.
- Diagnostic comparison maximum error: 4.163336342344337e-17.
- Same-type and incompatible-type contradiction fallback:
  exact direct-result equality.

### Performance benchmark

BI-006B-6J-10A measured nine species/stage scenarios,
five alternating direct/compressed measurement pairs per scenario.
Candidate generation was excluded from the timed interval.

| Species | Stage | Candidates | Evaluated | Direct median ms | Compressed median ms |
|---|---:|---:|---:|---:|---:|
| Zapdos | 0 | 160 | 107 | 3.758 | 3.114 |
| Zapdos | 1 | 320 | 221 | 7.018 | 5.446 |
| Zapdos | 2 | 2560 | 1727 | 53.354 | 41.045 |
| Bronzong | 0 | 160 | 102 | 3.307 | 2.364 |
| Bronzong | 1 | 320 | 217 | 7.019 | 5.149 |
| Bronzong | 2 | 2560 | 1664 | 52.084 | 39.299 |
| Heatran | 0 | 200 | 106 | 4.120 | 2.358 |
| Heatran | 1 | 400 | 224 | 8.132 | 5.192 |
| Heatran | 2 | 3200 | 1722 | 66.112 | 41.092 |

- Median speed ratio: 1.207-1.747.
- Candidate evaluation reduction: 30.94-47.00 percent.
- Candidate comparisons: 49,560 including contradiction audit.
- Maximum posterior error: 2.636779683484747e-16.
- Maximum measured compressed time: 42.330 ms.
- Earlier adaptive rebuild benchmark: 7.637x versus the
  earlier repeated-rebuild reference in its specific test scenario.
- These are local component benchmarks, not end-to-end AI latency.
- Final contradiction fallback adds direct reevaluation cost.
- Performance benchmark preceded the final HP helper and
  contradiction fallback changes.

### Known limitations

- Candidate templates are heuristic and not exhaustive legal
  joint IV/EV enumeration.
- Hidden Power stage 2 is not exhaustive across all IV assignments.
- Priors are not calibrated competitive usage probabilities.
- Soft likelihoods do not guarantee hard joint consistency.
- Unknown historical HP may fall back to current candidate HP.
- Missing current HP may be treated as full HP.
- Displayed HP percentages use a point estimate, not a complete
  possible-HP distribution.
- Unknown historical item/ability transitions are not fully modeled.
- Candidate regeneration after item/ability changes may change
  candidate support and prior weights.
- Compression equivalence is not established for every possible
  Gen IV move, ability, item or field combination.
- Public compression helper must not be treated as universally safe.
- Independent cartridge-level mechanics validation remains pending.
- New inference modules are not yet integrated into live AI decisions.
- No autonomous emulator loop is authorized.

### Deferred regression issues

Five existing test failures were reproduced against baseline
e8c8f4d1341a6b2a4eddd6c81a298497a2f4b68e:

- enemy_build_selection_test.js
- fast_attack_turn_test.js
- parallel_equivalence_test.js
- strategic_v03_test.js
- v05_optimized_equivalence_test.js

These are deferred to BI-010. The 26/26 result is scoped
to the approved inference regression suite, not the entire repository.

### Safety and next work

- Existing action ledger SHA-256 unchanged.
- No ledger WAL, SHM or journal sidecars.
- Production battle information database not created.
- No Dolphin operation performed.
- Completed historical battle must not be resumed.
- RECONCILED ledger state does not prove move execution.
- Next: remaining BI-006 mechanics/evidence integration review,
  followed by BI-007 HP ranges and damage decomposition.
- BI-008: event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategy and regression repair.
- BI-011: persistence and documentation.
- BI-012: separately authorized offline integration.

## BI-006D - Generation IV speed and action-order inference

### Status

Implementation and scoped regression validation completed.
Safe live inference is enabled by default.
Automatic live action-order probability updates remain deferred
until observation completeness and candidate coverage are verified.

### Mechanics implementation

- Generation IV effective Speed calculation.
- Integer rounding and stat-stage handling.
- Paralysis and Quick Feet.
- Choice Scarf, Iron Ball, Macho Brace and Power items.
- Swift Swim, Chlorophyll and weather suppression.
- Tailwind, Slow Start and Unburden.
- Embargo, Gastro Acid and Klutz interaction.
- Trick Room and move priority.
- Stall, Lagging Tail and Full Incense.
- Quick Claw and Custap Berry activation handling.
- Unresolved activation combinations are deferred.
- Legacy mechanics remain available explicitly.

### Reference validation

- 128,700 initial Speed reference comparisons.
- 795,600 extended Speed context comparisons.
- 819,000 additional suppression-context Speed comparisons.
- Total: 1,743,300 Speed comparisons against Pokemon Showdown.
- 210 suppression and 210 order-modifier comparisons.
- 890 action-order reference battles.
- 742 deterministic order comparisons.
- 100 Speed ties and 48 deferred reference cases.
- No reported mismatch in the validated deterministic cases.

Reference validation uses Pokemon Showdown Generation IV.
It is not independent cartridge or Battle Revolution verification.
Some mechanics probes use directly injected battle states
or artificial ability and species combinations.

### Observation and historical replay

- BattleState records relevant volatile effects.
- Item removal is represented by an empty item string.
- Item loss and order activation metadata are retained.
- Own and enemy observations are captured before moves.
- Historical item cache fallback has been removed.
- Item attribution distinguishes the affected Pokemon
  from another Pokemon's item effect.
- Historical HP, status, boosts and known item/ability
  are used during evidence replay.
- Deferred evidence is retained with diagnostic reasons.
- Adaptive Hidden Power inference exposes deferred diagnostics.
- Repeated equivalent observed-order conditions are deferred.
- Evidence IDs continue to prevent identical-ID duplication.

### Bayesian inference

- Generation IV observed-order candidate evaluation.
- Candidate-specific ability and item resolution.
- Candidate-specific weather suppression.
- Unresolved candidates prevent probability updates.
- Unconfirmed candidate coverage prevents probability updates.
- Contradictory evidence does not replace the previous distribution.
- Historical replay preserves deferred evidence diagnostics.
- Repeated equivalent conditions do not repeatedly multiply
  the posterior probability.

### Live integration and AI safety

LiveEnemyInference defaults to gen4-observed.

Legacy order inference requires explicit selection.

The current live input adapter deliberately sets:

- candidateCoverageConfirmed = false
- completeEffectHistory = false
- ownTailwind = null
- enemyTailwind = null
- trickRoom = null

Consequently, live order observations cannot currently authorize
a Bayesian probability update through the default path.

Damage inference remains available.

StrategicAgentDolphin uses the posterior evidence guard.
Stored evidence count alone does not authorize posterior use.
Deferred and contradictory evidence counts are excluded.

No Dolphin input authorization has been added.

### Final validation

BI-006D-9G-1:

- 37 JavaScript files passed syntax validation.
- 24/24 scoped regression scripts passed.
- Total elapsed time: 12.946 seconds.
- All six protected database and sidecar paths unchanged.

BI-006D-9G-2:

- Four additional mechanics scripts completed.
- Audit command reached its completion marker.
- Detailed audit output was not retained in the conversation.

BI-006D-9G-3:

- Safe default mode implemented.
- Explicit legacy compatibility preserved.
- 10/10 scoped regression scripts passed.
- StrategicAgentDolphin safe default verified.

These are scoped validations, not a complete repository test run.

### Known limitations

- Automatic candidate coverage verification is not implemented.
- Complete action-queue-time observation is not established.
- Live order inference therefore remains deferred by default.
- Unknown historical items and abilities may still depend on
  subsequently generated candidate configurations.
- Historical HP fallback remains limited when HP is unknown.
- Item and ability transitions are not fully modeled.
- Baton Pass volatile-effect transfer requires further validation.
- Quick Claw and Custap Berry historical activation handling
  is not complete.
- Repeated-order protection is conservative condition matching,
  not a complete statistical correlation model.
- Useful repeated random Speed-tie observations may be deferred.
- Legacy inference does not receive the same repetition protection.
- Different but correlated conditions may still over-update.
- Applied evidence is not necessarily informative evidence.
- Candidate probabilities are not empirically calibrated.
- Full AI decision quality and performance remain unverified.
- Previously identified baseline regression failures remain
  assigned to BI-010.
- No new Dolphin battle or autonomous operation was performed.

### Next development phase

BI-006E:

Review existing damage calculation and inference implementation.

Focus on:

- Ability and held-item damage modifiers.
- Weather, status, boosts and field modifiers.
- Critical hits and damage-roll distributions.
- Historical observation consistency.
- Candidate coverage and uncertainty.
- Reuse of existing Generation IV damage calculation modules.

Start with read-only source inspection.

Subsequent phases:

- BI-006F: remaining action-order exceptions and coverage.
- BI-006G: multi-observation consistency.
- BI-006H: inference accuracy, performance and conflict handling.
- BI-006V: independent mechanics validation.
- BI-007: HP ranges and damage decomposition.
- BI-008: observation and event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategic AI and full regression validation.
- BI-011: persistence and documentation.
- BI-012: separate guarded offline integration.

Do not resume the previously completed Dolphin battle.
Do not modify the existing action ledger or production battle
information database during inference development.


---

## BI-006E Interim Checkpoint - Through E-7D-5

### Checkpoint status

- BI-006E-1 through E-7D-5 implemented.
- BI-006E-SAVE-1 validation completed.
- This is an interim checkpoint, not final BI-006E completion.
- Next development step: BI-006E-7E.
- Existing live damage inference remains on its previous route.
- No Dolphin execution or autonomous battle operation was enabled.

### Damage calculation foundation

- Gen IV damage mechanics investigated using existing calculation
  libraries and controlled reference fixtures.
- Ability and held-item effects investigated.
- Canonical ability and item names preserved for calculation.
- Embargo and Gastro Acid handled through explicit effect context.
- Unknown suppression state causes conservative deferral.
- Weather, Reflect, Light Screen, Gravity and Trick Room
  represented through explicit field context.
- Unsupported or incomplete calculation contexts are deferred.
- Damage distributions preserve repeated damage-roll frequencies.
- Single-hit, fixed-damage and immunity distribution modes supported.
- Multi-hit and unsupported mechanics remain outside current scope.

### New modules

- src/gen4_damage_effect_context.js
  - resolveDamageEffectContext
  - Explicit ability and item suppression handling.

- src/gen4_damage_field_context.js
  - resolveDamageFieldContext
  - Explicit weather and field state validation.

- src/gen4_damage_distribution.js
  - buildDamageDistribution
  - getDamageLikelihood
  - Damage-roll frequency and likelihood calculation.

- src/gen4_enemy_item_candidates.js
  - Staged held-item candidate generation.
  - Stage 0: common and role-relevant candidates.
  - Stage 1: broader species and move-related candidates.
  - Stage 2: Gen IV Dex item candidates and empty item.
  - Known empty item is distinct from unknown item.
  - Candidate priors are heuristic.

- src/gen4_item_build_expansion.js
  - expandItemBuilds
  - Joint build and item candidate expansion.
  - Base probability mass preserved.
  - Candidate budget enforced without silent truncation.

- src/gen4_observed_damage.js
  - predictObservedDamage
  - Explicit critical-hit and effect context.
  - Restricted supported move scope.

- src/gen4_observed_damage_inference.js
  - updateBuildsFromObservedDamage
  - Exact received-damage likelihood.
  - Candidate coverage and context guards.
  - Contradictions preserve the prior.

- src/gen4_adaptive_item_belief.js
  - AdaptiveItemBelief
  - Diagnostic exploration separated from formal posterior.
  - Stage 0 to Stage 2 expansion.
  - Default candidate budget: 20000.
  - Historical item and ability transition guard.
  - Unknown item coverage does not authorize formal updating.
  - Diagnostic success does not establish candidate completeness.

- src/gen4_historical_damage_context.js
  - resolveHistoricalHP
  - createHistoricalSnapshot
  - resolveHistoricalDamageContext
  - HistoricalStateTimeline
  - Integer displayed HP, exact HP and explicit HP ranges.
  - Historical item, ability, status and boosts restoration.
  - Unknown historical item and ability require explicit continuity.
  - Timeline distinguishes reveal, unknown and observed change.
  - Snapshots are copied to prevent caller-side mutation.

- src/gen4_historical_damage_inference.js
  - updateHistoricalDamage
  - Received and dealt damage inference.
  - Marginalization over possible historical HP values.
  - Received damage matched against damage distributions.
  - Dealt damage matched against displayed HP transitions.
  - Default evaluation budget: 20000 calculations.
  - Unknown context and exceeded budget defer the update.
  - Contradictions preserve prior probabilities.
  - Zero reliability is deferred before contradiction evaluation.

### EnemyBelief integration

- src/enemy_belief.js updated.
- Existing legacy inference routes preserved.
- mechanics=gen4-observed:
  - Explicit observed received-damage inference.
- mechanics=gen4-historical:
  - damage: historical received-damage inference.
  - dealtDamage: historical dealt-damage inference.
- Existing evidence replay and transaction mechanisms reused.
- Duplicate evidence identity handling preserved.
- Historical snapshots supplied through evidence options.
- Current live damage route not switched to these new modes.
- AdaptiveItemBelief remains a separate experimental adapter.

### Confirmed validation results

- Adaptive item belief: 22 scenarios passed.
- Adaptive expansion verification:
  - 7 diagnostic contradictions resolved by Stage 1.
  - 0 Stage 2 resolutions demonstrated.
  - Diagnostic results did not authorize formal posterior updates.
- Historical damage context: 30 scenarios passed.
- Displayed HP reconstruction: 72114 comparisons passed.
- Historical damage inference: 24 scenarios passed.
- Historical belief integration: 15 scenarios passed.
- Integration test also reran the 24 inference scenarios.
- Final checkpoint syntax validation: 11 source files passed.
- Final checkpoint regression: 32 of 32 scripts passed.
- Regression elapsed time: 9.2782481 seconds.
- Git diff validation passed.
- Six protected database and sidecar paths unchanged
  during the checkpoint regression.

### Protected runtime paths

- data/dolphin/live/action_ledger.db
- data/dolphin/live/action_ledger.db-wal
- data/dolphin/live/action_ledger.db-shm
- data/battle_information/battle_information.db
- data/battle_information/battle_information.db-wal
- data/battle_information/battle_information.db-shm

### Known limitations and unresolved risks

1. Candidate coverage is not exhaustive.
   Stage 2 item coverage does not establish complete nature,
   IV, EV, ability or legal-build coverage.

2. Item and ability priors remain heuristic.
   Posterior probabilities are not empirically calibrated.

3. Historical continuity is not automatically established.
   A later item reveal does not prove earlier possession.
   A later ability reveal does not prove earlier ability state.

4. HistoricalStateTimeline is not yet automatically connected
   to live battle events or evidence capture.

5. Historical damage inference and adaptive item exploration
   are not yet integrated into one production inference route.

6. Existing EnemyBelief historical preprocessing may replace
   unknown historical item or ability with candidate state.
   Audit this interaction before enabling the historical route
   in live inference.

7. Historical HP alternatives currently use uniform weights.
   Sequential HP posterior tracking is not implemented.

8. Displayed HP reconstruction follows the existing Showdown
   display model. Dolphin gauge uncertainty requires its own
   explicit observation model.

9. Dealt damage inference currently accepts non-KO integer
   percentage transitions only. Exact and range-based dealt
   damage transitions remain unsupported.

10. HP-incompatible candidates currently cause conservative
    deferral rather than automatic candidate elimination.

11. Critical-hit uncertainty, multi-hit moves, residual damage,
    unsupported variable-power moves and incomplete mechanics
    contexts require further handling.

12. Ability activation state and item suppression semantics
    require additional verification for broader mechanics.

13. Candidate and evaluation budgets are count limits,
    not wall-clock latency guarantees.

14. Replay cost grows with evidence count.
    End-to-end latency and cumulative replay budgets have
    not yet been validated.

15. Repeated or correlated damage evidence may overstate
    posterior confidence. Event identity alone is not a
    complete statistical independence guarantee.

16. Regression success does not establish full Gen IV
    mechanics equivalence, strategic quality or Dolphin
    execution correctness.

17. Applied evidence count does not necessarily establish
    that evidence was informative.

18. Existing baseline failures outside the scoped regression
    remain deferred to the broader BI-010 audit.

### Next development step: BI-006E-7E

Begin with read-only inspection of:

- src/enemy_belief.js
- src/gen4_adaptive_item_belief.js
- src/gen4_historical_damage_context.js
- src/gen4_historical_damage_inference.js
- src/evidence_context.js
- src/battle_state.js
- src/battle_evidence.js
- src/live_enemy_inference.js
- src/agents/strategic_agent_dolphin.js
- Relevant posterior selection and refresh modules.

Recommended implementation sequence:

E-7E-1:
- Audit current candidate state versus historical state.
- Verify evidence snapshots cannot be silently overwritten.
- Review item and ability continuity provenance.
- Verify candidate identity and posterior replay semantics.

E-7E-2:
- Connect historical snapshot construction to evidence capture.
- Preserve unknown fields explicitly.
- Distinguish observation from inferred continuity.
- Do not automatically confirm candidate coverage.

E-7E-3:
- Integrate adaptive item diagnostics with historical inference.
- Rebuild from the original prior when candidate space changes.
- Do not splice new candidates into an existing posterior.
- Keep unsupported evidence deferred.

E-7E-4:
- Add opt-in live inference routing.
- Keep the existing production route until validation succeeds.
- Verify deferred and contradictory evidence cannot influence
  AI posterior selection incorrectly.

E-7E-5:
- Benchmark realistic build counts and historical replay.
- Measure Stage 0, Stage 1 and Stage 2.
- Measure one, five, ten and twenty evidence records.
- Record median, tail latency and evaluation counts.
- Check budget behavior and deterministic replay.

E-7E-6:
- Validate AI input and posterior selection.
- Run scoped integration and regression tests.
- Do not enable Dolphin input execution.

E-8:
- Final BI-006E audit.
- Update documentation and save to GitHub.
- Record remaining limitations before advancing to BI-007.

### Development safety rules

- Repository: kido6298-pixel/Project-UI-Pokemon
- Branch: develop
- Do not modify Project U.I. main application.
- Do not use hidden opponent information.
- Do not modify protected runtime databases.
- Do not resume the completed Dolphin battle.
- Do not submit or retry controller input.
- Do not use git add . or git clean.
- Stage only explicitly approved files.
- Preserve unrelated untracked files.
- Keep execution_authorized and ready_for_execution false.
- Combine PowerShell operations where practical.
- Check command exit codes before reporting PASS.


## BI-006E-7E Completion Record

Date: 2026-11-29

Repository: kido6298-pixel/Project-UI-Pokemon
Branch: develop

Baseline commit:
378412736bf368c06db9b35187815d71e88bc20e

### Current development status

- BI-006E-7E-1: PASS
- BI-006E-7E-2: PASS
- BI-006E-7E-3: PASS
- BI-006E-7E-4: PASS
- BI-006E-7E-5: PASS
- BI-006E-7E-6: PASS
- BI-006E-8-A: PASS

Implementation and scoped regression validation are complete.

This completion record supersedes the earlier recommended
BI-006E-7E implementation sequence.

GitHub publication remains pending.

### BI-006E-7E-1: Historical replay audit

- Audited historical state restoration.
- Audited candidate identity changes.
- Reproduced historical item overwrite risk using a synthetic
  inconsistent-state fixture.
- The synthetic fixture does not prove the same inconsistency
  occurs during ordinary live battles.
- Established the historical replay isolation requirements.

### BI-006E-7E-2: Historical state integration

- Historical damage evaluation receives independent candidate
  copies instead of candidates overwritten by current state.
- Historical HP, item, ability, status and boosts are resolved
  using historical snapshots.
- Added opt-in historical observation tracking.
- Captured pre-move historical snapshots.
- Preserved unknown historical fields explicitly.
- Added item and ability continuity resolution.
- Observation endpoints alone do not prove continuity.
- Transition coverage must be confirmed separately.
- Item and ability reveals are treated conservatively.
- Recorded historical candidate identity sets.
- Candidate identity changes defer incompatible evidence.
- Deferred or contradictory evidence preserves the previous
  valid probability distribution.

Historical continuity does not automatically become confirmed
merely because no transition was observed.

### BI-006E-7E-3: Adaptive item inference

- Added formal historical received/dealt damage replay.
- Historical evidence does not automatically trigger diagnostic
  item expansion.
- Candidate expansion rebuilds the original prior.
- Existing posterior mass is not transferred into new candidates.
- Candidate lineage and deterministic identity are preserved
  where applicable.
- Stage transition metadata records retained, added and removed
  candidates and prior probability mass.
- Unknown item coverage remains unconfirmed.
- Candidate expansion does not establish complete coverage.
- Unsafe historical transitions defer formal evaluation.
- Candidate budget violations block formal evaluation.
- Oversized fallback candidates remain diagnostic only.
- Blocked formal evaluation does not expose a usable formal prior.

Default adaptive limits:

- maxCandidates: 20000
- maxStage: 2
- maxHistoricalReplayEvaluations: 20000

Historical replay budget metadata:

- limit
- used
- remaining
- deferredCount

The replay budget applies to each rebuild operation.
It is not a lifetime or wall-clock execution limit.

Individual evidence records can impose smaller evaluation limits.

### BI-006E-7E-4: Live historical inference

New module:

- src/gen4_live_historical_input.js

Modified modules:

- src/live_enemy_inference.js
- src/evidence_context.js

Historical tracking is explicitly opt-in.

Supported evidence:

- Received damage.
- Dealt damage.

The historical input builder validates evidence identifiers,
move information, historical snapshots and supported damage
observation formats.

The current live input builder does not confirm:

- Candidate coverage.
- Complete damage context.
- Item continuity.
- Ability continuity.

Consequently, eligible historical evidence is stored but
formal evaluation remains deferred.

The opt-in historical damage path does not fall back to the
legacy damage path for the same event.

The default legacy inference route remains unchanged.

Historical live counters distinguish stored, deferred and
skipped received/dealt damage evidence.

No automatic historical production activation was performed.

### BI-006E-7E-5: Performance and reproducibility

Benchmark environment:

- Node.js v26.13.1
- Intel Core i7-13700F
- Approximately 31.72 GB RAM

Permanent benchmark:

- tests/gen4_historical_performance_test.js
- 19 scenarios.

Extended benchmark:

- 25 scenarios including up to 100 evidence records.
- Mixed and dealt damage replay: 10/10 PASS.
- Real evaluation budget boundary: 7/7 PASS.

Historical replay benchmark:

| Evidence records | Median ms | P95 ms |
| --- | ---: | ---: |
| 1 | 0.193 | 0.420 |
| 5 | 1.436 | 3.798 |
| 10 | 4.510 | 4.972 |
| 20 | 16.397 | 17.656 |
| 50 | 88.955 | 93.050 |
| 100 | 341.888 | 347.507 |

Deferred live evidence benchmark:

| Evidence records | Median ms | P95 ms |
| --- | ---: | ---: |
| 1 | 0.322 | 0.956 |
| 5 | 1.551 | 1.705 |
| 10 | 4.130 | 4.744 |
| 20 | 13.413 | 13.970 |
| 50 | 70.300 | 71.575 |
| 100 | 263.004 | 270.525 |

These measurements include sequential evidence registration
and repeated rebuild operations.

They are not isolated per-turn strategy latency measurements.

Item expansion median latency:

| Species | Stage 0 ms | Stage 1 ms | Stage 2 ms |
| --- | ---: | ---: | ---: |
| Infernape | 0.389 | 1.110 | 9.569 |
| Bronzong | 0.716 | 2.058 | 19.257 |
| Garchomp | 0.336 | 0.918 | 9.492 |

Candidate expansion observations:

| Species | Base | Stage 0 | Stage 1 | Stage 2 |
| --- | ---: | ---: | ---: | ---: |
| Infernape | 13 | 117 | 312 | 2743 |
| Bronzong | 26 | 234 | 572 | 5486 |
| Garchomp | 13 | 117 | 286 | 2743 |
| Zapdos | 13 | 117 | 286 | 2743 |
| Suicune | 13 | 117 | 273 | 2743 |
| Tyranitar | 13 | 117 | 338 | 2743 |
| Heatran | 13 | 117 | 299 | 2743 |
| Metagross | 13 | 117 | 286 | 2743 |

All tested unknown-item stages retained unconfirmed coverage.

Stage 2 includes items that are not necessarily competitive
held-item choices.

The largest observed new prior mass during stage transitions
was approximately 57.52 percent.

Real damage evaluation budget boundary:

- 200 candidates.
- 100 historical HP alternatives per candidate.
- 20000 required evaluations.

| Limit | Result | Evaluations | Elapsed ms |
| --- | --- | ---: | ---: |
| 19999 | Deferred | 0 | 35.568 |
| 20000 | Applied | 20000 | 527.883 |
| 20001 | Applied | 20000 | 473.358 |

Budget deferral preserves the previous valid distribution.

Performance measurements were recorded before the final
prior-capture implementation.

They are historical benchmark observations, not guaranteed
production performance limits.

### BI-006E-7E-6: Guarded strategy integration

New module:

- src/gen4_strategy_posterior_guard.js

EnemyBelief captures priorBuilds before evidence replay.

AdaptiveItemBelief preserves the formal replay prior when
formal evaluation is available.

Prior and posterior distributions are independent copies.

Guard checks:

- Evidence accounting.
- Applied evidence count.
- Candidate identity uniqueness and consistency.
- Finite nonnegative probabilities.
- Normalized probability distributions.
- Unresolved contradictions.
- Unsafe historical replay deferral reasons.
- Historical replay budget.
- Diagnostic-only candidate metadata.
- Adaptive candidate coverage and budget metadata.
- Actual probability distribution change.

Probability comparison:

- Total variation distance.
- Numerical threshold: 1e-9.

The guard does not independently establish historical provenance
for every applied evidence record.

Ordinary deferred evidence can coexist with applied evidence
when the posterior remains valid and the guard permits it.

StrategicAgentDolphin configuration:

    new StrategicAgentDolphin(
        side,
        random,
        {guardedPosterior: true}
    )

Default guardedPosterior: false.

The option must be a boolean.

Enabling guardedPosterior also enables historical observation
tracking for its LiveEnemyInference instance.

AdaptiveItemBelief is not automatically connected.

resolveStrategyBuilds:

- Preserves legacy selection when guarded mode is disabled.
- Evaluates posterior against the captured prior.
- Checks species, level, item, ability and observed moves.
- Refreshes supported current battle state.
- Selects and normalizes retained candidates.
- Requires guarded posterior target coverage.
- Falls back to existing prior estimation when rejected.

Preserved strategy settings:

- buildLimit: 5
- targetCoverage: 0.95
- buildRiskWeight: 0.25

The legacy prior fallback is not guaranteed to reach the
same 95 percent coverage target.

lastPosteriorDecision records eligibility, rejection reasons,
selected coverage and posterior-use status.

The actual choose path was validated with synthetic posteriors.

Attack and switch evaluation were verified.

Changing posterior weights changed evaluation scores.

A final action change was not required.

Real historical damage inference was separately connected
to guarded strategy candidate selection.

A complete real live observation to final action-selection
pipeline has not yet been validated.

No improvement in battle win rate is claimed.

### Validation record

| Validation | Result |
| --- | --- |
| Historical audit | 17/17 PASS |
| Historical replay probe | 10/10 PASS |
| Historical continuity | 17/17 PASS |
| Historical observation | 20/20 PASS |
| Historical replay guard | 16/16 PASS |
| Adaptive historical replay | 16/16 PASS |
| Adaptive expansion audit | 36/36 PASS |
| Adaptive prior transition audit | 35/35 PASS |
| Adaptive stage transition | 16/16 PASS |
| Adaptive candidate budget | 18/18 PASS |
| Replay budget audit | 20/20 PASS |
| Historical replay budget | 25/25 PASS |
| Adaptive regression | 36/36 PASS |
| Cross-feature audit | 18/18 PASS |
| Multi-species audit | 8/8 PASS |
| Live historical input | 24/24 PASS |
| Live historical configuration | 20/20 PASS |
| Live received damage | 22/22 PASS |
| Live dealt damage | 32/32 PASS |
| Permanent performance benchmark | 19/19 PASS |
| Extended performance benchmark | 25/25 PASS |
| Real budget boundary | 7/7 PASS |
| Mixed and dealt replay | 10/10 PASS |
| Strategy guard audit | 29/29 PASS |
| Strategy prior capture | 19/19 PASS |
| Nested real evidence validation | 4/4 PASS |
| Guarded strategy selection | 28/28 PASS |
| Actual choose path | 15/15 PASS |
| Real inference integration | 17/17 PASS |
| Integrated regression | 23/23 PASS |
| Configuration safety | 8/8 PASS |
| Final regression | 24/24 PASS |

Counts refer to separate validation runs and must not be
added together as unique test counts.

Final regression includes 23 approved test files and the
legacy live inference test with its log-writing block
suppressed in memory.

The complete repository test suite was not executed.

### Regression expectation corrections

tests/live_enemy_inference_test.js:

- Corrected outdated acceptance expectations for unverified
  observed move-order evidence.
- Added deferred-order accounting.
- The original failure was reproduced against the baseline.

tests/enemy_build_selection_test.js:

- Corrected outdated candidate-count expectations.
- The original failure was reproduced against the baseline.
- Production candidate-selection behavior was not changed
  solely to satisfy the outdated test.

tests/gen4_historical_damage_belief_test.js:

- Added historical replay isolation tests.
- Added direct inference comparison.
- Added unconfirmed continuity and explicit historical item tests.

### Remaining limitations and next development

1. Historical live evidence qualification.

   Establish reliable provenance for candidate coverage,
   complete context and item/ability continuity.

   Do not simply set confirmation flags to true.

2. Historical observation completeness.

   Review repeated moves in the same turn, ability restoration,
   relevant volatile effects and incomplete event coverage.

3. Adaptive strategy integration.

   AdaptiveItemBelief is not automatically connected.
   Diagnostic candidate sets must not become formal posteriors
   without independently established coverage.

4. Candidate identity and replay.

   Candidate-set changes currently defer incompatible evidence.
   Justified replay migration remains future work.

5. Candidate merging.

   Review IV-dependent mechanics, including Hidden Power
   type and power, before extending candidate merging.

6. Strategy coverage.

   Evaluate rejection frequency under the five-candidate,
   95 percent guarded posterior requirement.

   Evaluate the quality of prior fallback.

7. Performance and memory.

   Prior capture introduces additional candidate copies.
   Serialized size sampling was completed.

   Exact byte counts were not supplied in the validation summary.

   Peak heap allocation, garbage collection impact and
   long-running memory retention remain unverified.

   Realistic mixed-evidence scaling requires further validation.

8. Battle quality.

   Validate the complete qualified historical evidence to final
   action-selection pipeline.

   Conduct controlled battle simulations before claiming
   improved battle performance.

9. Dolphin integration.

   No controller authorization is granted by BI-006E.

   Do not resume the completed battle or retry controller input.

### Safety status

- execution_authorized: false
- ready_for_execution: false
- Default guarded mode: disabled.
- Default historical tracking: disabled.
- Adaptive automatic connection: none.
- Hidden opponent information: not used.
- Protected runtime database access: none during validation.
- Dolphin execution: none.
- Completed battle: not resumed.
- Existing production inference route: preserved.

### Resume instructions

Current phase: BI-006E-8-B.

Implementation and scoped final regression are complete.

Next:

- BI-006E-8-C: stage the explicit publication allowlist,
  commit and push to develop.
- BI-006E-8-D: verify local and remote commit identity.
- Review unresolved limitations before defining BI-007.

Do not restart completed BI-006E-7E implementation steps.

The BI-007 implementation scope is not yet finalized.

The baseline commit is not the final publication commit.

Do not use git add . or git clean.

Preserve unrelated untracked files.

### Publication inventory

Modified implementation files:

- src/agents/strategic_agent_dolphin.js
- src/enemy_belief.js
- src/evidence_context.js
- src/gen4_adaptive_item_belief.js
- src/gen4_historical_damage_context.js
- src/live_enemy_inference.js
- tests/enemy_build_selection_test.js
- tests/gen4_historical_damage_belief_test.js
- tests/live_enemy_inference_test.js

New implementation and test files:

- src/gen4_live_historical_input.js
- src/gen4_strategy_posterior_guard.js
- tests/gen4_adaptive_candidate_budget_test.js
- tests/gen4_adaptive_historical_replay_test.js
- tests/gen4_adaptive_stage_transition_test.js
- tests/gen4_guarded_strategy_selection_test.js
- tests/gen4_historical_continuity_test.js
- tests/gen4_historical_observation_test.js
- tests/gen4_historical_performance_test.js
- tests/gen4_historical_replay_budget_test.js
- tests/gen4_historical_replay_guard_test.js
- tests/gen4_live_historical_config_test.js
- tests/gen4_live_historical_dealt_test.js
- tests/gen4_live_historical_input_test.js
- tests/gen4_live_historical_integration_test.js
- tests/gen4_live_historical_received_test.js
- tests/gen4_strategy_posterior_guard_test.js
- tests/gen4_strategy_prior_test.js

Updated documentation:

- HANDOFF.md
- PROJECT_STATUS.md
- CHANGELOG.md
- docs/BATTLE_INFORMATION_SPEC.md

Total intended publication files: 31.

Excluded unrelated untracked files: 16.

Excluded files are under pokemon_knowledge/tools/.

Only explicitly approved files may be staged.


## BI-007 Diagnostic Foundation Completion Record

### Scope and status

- Status: DIAGNOSTIC_FOUNDATION_COMPLETE
- Completed implementation and validation: BI-007-1 through BI-007-7-A.
- Production HP calibration: UNVERIFIED.
- Live event recognition: NOT_CONNECTED.
- EnemyBelief integration: NOT_CONNECTED.
- Formal evidence generation: DISABLED.
- Formal candidate elimination: DISABLED.
- Probability updates: DISABLED.
- execution_authorized: false
- ready_for_execution: false

This checkpoint completes the Python diagnostic foundation.
It does not establish production-ready HP inference or autonomous battle execution.

### Implemented modules

1. dolphin_adapter/hp_observation.py
   - Contiguous HP bar observation.
   - Deterministic color selection.
   - Disconnected column and mixed bar color detection.
   - Uncalibrated diagnostic percentage ranges.
   - Legacy recognition remains unchanged.

2. dolphin_adapter/hp_candidate_resolution.py
   - Integer current HP candidate enumeration.
   - Multiple maximum HP candidates.
   - Maximum HP input range: 1 through 714.
   - Formal candidate space remains unfiltered.
   - Diagnostic uniqueness does not verify actual HP.

3. dolphin_adapter/hp_observation_timeline.py
   - Battle, subject, species and appearance identity.
   - Strict sequence ordering.
   - Continuity and sequence gap protection.
   - Diagnostic increase, decrease and overlapping range classification.
   - Unknown observations are not bypassed.
   - Default history capacity: 1024 records.
   - Snapshot isolation and atomic failed append.

4. dolphin_adapter/hp_change_attribution.py
   - Direct damage, residual damage, recoil, entry hazard and recovery.
   - Multiple relevant events classified as mixed.
   - Duplicate event detection.
   - Conflicting duplicate protection.
   - Identity, interval and coverage checks.
   - External event labels are not independently verified.

5. dolphin_adapter/hp_inference_bridge.py
   - Diagnostic integer damage candidates per maximum HP.
   - Maximum HP identity preserved.
   - Mixed and unsupported damage causes held.
   - Low or unknown HP and possible fainting held.
   - Formal evidence remains null.
   - No EnemyBelief calls or probability changes.

### Added regression tests

- tests/dolphin_hp_observation_test.py
- tests/dolphin_hp_candidate_resolution_test.py
- tests/dolphin_hp_observation_timeline_test.py
- tests/dolphin_hp_change_attribution_test.py
- tests/dolphin_hp_inference_bridge_test.py

### Validation records

BI-007-2-B:
- Synthetic pixel observation tests: PASS.
- Legacy regression: 2/2 PASS.

BI-007-2-C:
- Saved images discovered: 483.
- Supported battle observations: 110.
- Legacy numeric observations: 89.
- New numeric observations: 89.
- Contiguous observations: 89.
- Ambiguous observations: 0.
- Low or unknown observations: 21.
- Low HP extension observations: 20.
- Legacy numeric observations newly held: 0.
- Numeric recognition rate: 80.91 percent.
- Assertions: 1960.
- Recognition errors: 0.
- Determinism and input integrity: PASS.

BI-007-3-A:
- Assertions: 23932.
- Hypothetical renderer combinations: 7953.
- Integer HP resolution: PASS.
- Multiple maximum HP resolution: PASS.
- Real image fixtures: 3/3 PASS.
- Formal candidate preservation: PASS.

BI-007-4-A:
- Timeline tests: PASS.
- Regression modules: 5/5 PASS.
- Identity, continuity and sequence protection: PASS.
- Unknown observation bridging: BLOCKED.
- Timeline capacity: PASS.

BI-007-5-A:
- Attribution tests: PASS.
- Regression modules: 6/6 PASS.
- Direct and mixed damage separation: PASS.
- Duplicate and incomplete context protection: PASS.

BI-007-6-A:
- Diagnostic bridge tests: PASS.
- Regression modules: 7/7 PASS.
- Brute force damage candidate cross check: PASS.
- Maximum HP identity: PRESERVED.
- Low HP and fainting protection: PASS.
- Authorization isolation: PASS.

BI-007-7-A:
- Assertions: 604.
- Synthetic integration scenarios: 10.
- Saved battle observations: 110.
- Unverified image pairs held: 109.
- End to end diagnostic pipeline: PASS.
- JSON compatibility: PASS.
- Deterministic results: PASS.
- Input integrity: PASS.
- Timeline capacity stress: PASS.
- Appended records: 4096.
- Retained records: 1024.
- Implementation integrity: 10/10 PASS.

### Performance measurements

HP observation:
- Legacy p50: 1.3839 ms.
- Legacy p95: 1.5123 ms.
- New p50: 1.6343 ms.
- New p95: 1.7434 ms.

Diagnostic bridge:
- 1 maximum HP: p50 0.2138 ms, p95 0.3359 ms.
- 10 maximum HP values: p50 2.1125 ms, p95 2.2938 ms.
- 50 maximum HP values: p50 11.6067 ms, p95 11.8626 ms.
- 100 maximum HP values: p50 26.1086 ms, p95 26.7631 ms.

Full synthetic diagnostic pipeline:
- p50: 4.882 ms.
- p95: 5.190 ms.

Measurements exclude live screen capture, JavaScript inference,
controller operations and full battle decision latency.
No production latency guarantee is established.

### Known limitations

- The nominal HP bar geometry is 227 pixels.
- The legacy excluded left region is 33 pixels.
- The nominal diagnostic range uses a plus/minus one pixel assumption.
- This is not a calibrated production error bound.
- The actual PBR rendering and quantization model remains unverified.
- Adjacent color noise and missing terminal pixels may be indistinguishable
  from valid contiguous observations.
- Mixed colors within a single column are not independently rejected.
- The low-level observation module does not independently verify screen type.
- The legacy low HP range of 0 through 15 percent is diagnostic only.
- Hypothetical renderer tests do not establish actual HP accuracy.
- Actual zero HP cannot be inferred from an empty visible bar.
- Maximum HP candidates are externally supplied, not generated from
  the actual EnemyBelief candidate distribution.
- Observation continuity is externally supplied and not independently proven.
- Event coverage and event labels are externally supplied.
- Duplicate event handling is local to an attribution call.
- Cross-interval event provenance and global deduplication are not established.
- Conflicting duplicate events are held; their diagnostic metadata may
  depend on which conflicting event was supplied first.
- Diagnostic damage ranges are not likelihood distributions.
- No calibrated damage evidence is submitted to EnemyBelief.
- Actual battle performance and win-rate improvements remain unverified.
- The final regression was scoped to seven Python test modules.
- A full project-wide regression was not performed at this checkpoint.

### Safety boundaries

- No database access during BI-007 implementation and validation.
- No Dolphin execution.
- No controller input.
- No completed battle resumed.
- No hidden opponent state accessed.
- No formal candidate elimination.
- No probability update.
- No unconditional historical inference connection.
- Existing tracked production implementation was not modified
  during the diagnostic foundation implementation.
- Unrelated untracked files must remain outside the BI-007 commit.

### Remaining development

- Establish independently verified HP rendering calibration.
- Establish actual event recognition and event coverage.
- Verify observation identity and continuity using battle observations.
- Connect diagnostic observations to the existing JavaScript inference
  architecture through an explicitly guarded interface.
- Preserve BI-006E historical candidate and replay budget protections.
- Preserve all existing execution safety boundaries.
- Review remaining BI-006F/G/H/V work before declaring the broader
  battle information system complete.
- BI-008: observation and event recognition.
- BI-009: read-only AI input integration.
- BI-010: strategic AI integration and full regression.
- BI-011: persistence and documentation.
- BI-012: separately guarded offline integration.

The remaining BI-007 production calibration and formal inference
integration requirements must not be silently marked complete.

Recorded at: 2026-11-29 15:36:49 +09:00

### Diagnostic data contract

Observation:
- schema_version
- quality
- diagnostic_percent_range
- range_calibrated
- exact_hp_verified
- usable_for_inference

Timeline identity:
- battle_id
- subject_id
- species
- appearance_id
- sequence
- continuity_confirmed

Event identity:
- event_id
- battle_id
- subject_id
- species
- appearance_id
- previous_sequence
- current_sequence
- kind
- observed

Bridge output:
- attribution
- before_candidates
- after_candidates
- damage_candidates
- diagnostic_damage_range
- diagnostic_available
- formal_evidence
- formal_evidence_authorized
- formal_candidate_elimination_authorized
- probability_update_authorized
- usable_for_inference
- execution_authorized
- ready_for_execution

A diagnostic_available value of true is not permission to update
candidate probabilities.

The formal_evidence field must remain null at this checkpoint.


## BI-008 IMPLEMENTATION CHECKPOINT

Date: 2026-11-29
Branch: develop
Base commit: 27805c9424bb5003acec51f0175ba3a15f645511

Status:
- BI-008-1 through BI-008-7 completed.
- BI-008-8 documentation and repository checkpoint in progress.
- Runtime integration remains pending.
- No live Dolphin execution or controller input authorized.

### Implemented capabilities

- Diagnostic move-message recognition.
- Persistent move recognition templates.
- Diagnostic own/enemy actor recognition.
- Persistent actor recognition templates.
- Message timeline and duplicate suppression.
- Conservative command-screen boundary candidates.
- Adjacent HP/message temporal association.
- Multi-frame HP/message temporal association.
- HP observation availability gate.
- Stale HP reference retention and restoration.
- Hidden HP interval endpoint comparison.
- Stream, battle, subject, species, appearance and side isolation.
- Bounded diagnostic windows.
- Cross-module integration regression.

### Confirmed validation

- BI-008-5-A: 404 assertions.
- BI-008-5-B / 6-A: 534 assertions.
- BI-008-6-E: 1119 assertions.
- BI-008-6-F: 555 assertions.
- BI-008-7-A: 14/14 regression suites.
- BI-008-7-A elapsed: 24.592 seconds.
- BI-008-7-B: 17866 assertions.
- Negative integration scenarios: 9/9.
- Real image integration: 460/460.
- Message image HP protection: 10/10.
- Unordered message events: 0.
- Unordered boundary events: 0.
- Unordered HP restorations: 0.
- Existing implementation integrity: 318/318.
- Integration pipeline p50: 8.037 ms.
- Integration pipeline p95: 78.5834 ms.
- Integration test elapsed: 18.607 seconds.

### Important limitations

- Recognition templates currently cover earthquake and crunch.
- Template validation is not independent accuracy calibration.
- Arbitrary nicknames and full actor-prefix recognition remain unverified.
- Saved image order is not verified live capture continuity.
- Stream IDs and target identity are supplied by callers.
- HP rendering and diagnostic ranges remain uncalibrated.
- HP panels can disappear during attack animations.
- Unsupported screens and low_or_unknown HP observations are held.
- Some unknown screens contain visible HP panels and are conservatively excluded.
- Missing HP observations are never interpreted as zero HP.
- Stale HP references are not current HP measurements.
- Hidden interval comparison does not establish individual move damage.
- Multiple or unresolved message events prevent single-move association.
- Same-turn message transitions remain conservatively held.
- Maximum diagnostic interval: 120 frames, provisional.
- Stable command boundary threshold: 2 frames, provisional.
- Actual event coverage and damage cause remain unverified.
- No formal evidence generation.
- No probability updates or formal candidate elimination.
- No EnemyBelief integration.
- No automatic adaptive item expansion.
- No production database writes.
- No Dolphin execution or controller input.

### Authorization state

diagnostic_only: true
recognition_calibrated: false
event_coverage_confirmed: false
formal_event_authorized: false
usable_for_inference: false
execution_authorized: false
ready_for_execution: false

### Diagnostic observation contracts

ActorMoveMessageRecognizer:
- Recognizes supported move and actor candidates.
- Actor and move candidates are not verified events.

MessageEventTimeline:
- Monotonic sequence validation.
- Duplicate suppression.
- Conservative boundary handling.
- Holds changed messages without established boundaries.

DiagnosticMessageObserver:
- Combines boundary detection and message timeline.
- Stable command screens provide diagnostic boundary candidates.
- Caller continuity flags are not provenance verification.

associate_message_hp:
- Adjacent observation association.
- Requires compatible identity and diagnostic HP decrease.
- Does not establish actual damage cause.

associate_message_hp_window:
- Supports bounded windows of up to 120 frames.
- Requires complete supplied message sequence.
- Rejects incompatible HP increases and message conflicts.
- Does not interpolate HP.

gate_hp_observation:
- Accepts contiguous diagnostic HP ranges only on
  battle_command and battle_move screens.
- Message display and unsupported screens are unavailable.
- low_or_unknown observations remain unavailable.
- Availability is not calibrated visibility verification.

HPVisibilityTracker:
- Separates current HP from stale reference HP.
- Resets references on identity or continuity changes.
- Records restoration candidates without verifying HP change.

analyze_hidden_hp_interval:
- Accepts 3 to 120 supplied frames.
- Requires available initial and final HP observations.
- Requires unavailable intermediate HP observations.
- Checks stream, battle, subject, appearance and side consistency.
- Rejects sequence gaps and switch screens.
- Reports diagnostic endpoint percentage-point differences.
- Single-message temporal association requires one compatible
  diagnostic message candidate.
- Does not attribute actual damage to individual moves.

### Runtime integration requirements

The above modules remain diagnostic building blocks.
A production observation envelope must bind all outputs
to the same captured frame and verified identity context.

The continuous HP window API assumes that its input
observations have already passed availability checks.

No diagnostic association may be converted directly
into formal historical damage evidence.

Known gaps:
- No independent recognition calibration.
- No verified live stream provenance.
- No verified event coverage.
- No reliable same-turn multi-message segmentation.
- No general HP panel detector for unknown screens.
- No calibrated low-HP renderer model.
- No automatic inference authorization.

### BI-008 implementation manifest
- `dolphin_adapter/move_message_recognition.py`
- `dolphin_adapter/move_message_templates.py`
- `dolphin_adapter/move_message_templates.json`
- `dolphin_adapter/actor_message_recognition.py`
- `dolphin_adapter/actor_message_templates.json`
- `dolphin_adapter/message_event_timeline.py`
- `dolphin_adapter/message_boundary_recognition.py`
- `dolphin_adapter/message_hp_association.py`
- `dolphin_adapter/message_hp_window.py`
- `dolphin_adapter/hp_visibility_gate.py`
- `dolphin_adapter/hidden_hp_interval.py`
- `tests/dolphin_move_message_recognition_test.py`
- `tests/dolphin_move_message_templates_test.py`
- `tests/dolphin_actor_message_recognition_test.py`
- `tests/dolphin_message_event_timeline_test.py`
- `tests/dolphin_message_boundary_recognition_test.py`
- `tests/dolphin_message_hp_association_test.py`
- `tests/dolphin_message_hp_window_test.py`
- `tests/dolphin_hp_visibility_gate_test.py`
- `tests/dolphin_hidden_hp_interval_test.py`
- `tests/dolphin_message_hp_integration_test.py`
