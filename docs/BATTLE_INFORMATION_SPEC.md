 Battle Information Specification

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

## BI009 - Diagnostic Observation and Strategy Gateway

### 1. Scope and development baseline

- Date: 2026-11-29.
- Branch: develop.
- Base commit: 4c2bc13d61c840e30fa0f828e3f3f2a00052f40a.
- Previous milestone: BI008 diagnostic message and HP observation foundation.
- Target: Generation IV singles, six Pokemon presented, three selected, level 50.
- BI009 adds a diagnostic observation boundary and an offline strategy evaluation gateway.
- Existing strategic AI, battle execution, controller and persistence implementations are not modified.
- Implementation files: 14.
- Test files: 20.
- Collected source files: 34.
- Source lines: 12338.
- Source bytes: 293293.
- Final audit report bytes: 326691.
- Existing unrelated Git entries: 16, excluded from BI009.
- This milestone does not authorize autonomous battle execution.

### 2. Architecture

Diagnostic data flow:

    Saved or supplied image
        -> ObservationPipeline
        -> ObservationIdentityTracker
        -> ObservationSession
        -> ObservationEventBridge
        -> TransactionalObservationProcessor
        -> Diagnostic observation envelope
        -> Strict JSON transport
        -> Strategy observation preparation
        -> Offline HP scenario evaluation
        -> Existing strategy AI
        -> Strategy fallback
        -> Strategy result guard
        -> Guarded diagnostic strategy result

This is a component architecture, not a continuously running live battle loop.

The Python observation components and Node.js strategy components have been tested separately and through language-boundary regression tests.

The offline strategy bridge invokes the existing AI evaluation interface using saved session and team fixtures.

No existing runtime entry point is intentionally connected to the new gateway.

### 3. Implementation inventory

#### Python observation layer

- dolphin_adapter/observation_envelope.py
  - Defines the common observation schema.
  - Validates required fields, types, HP ranges and authorization metadata.
  - Separates current observations from historical references.

- dolphin_adapter/observation_pipeline.py
  - Combines existing screen, species, HP and message recognition.
  - Produces diagnostic observation envelopes.
  - Protects against treating message-obscured HP as current HP.
  - Generates image fingerprints.

- dolphin_adapter/observation_session.py
  - Maintains bounded observation history.
  - Validates battle, stream and sequence consistency.
  - Manages historical HP references and reference age.
  - Prevents stale references from becoming current observations.

- dolphin_adapter/observation_identity_tracker.py
  - Tracks diagnostic enemy appearance episodes.
  - Maintains identity candidates only under supported continuity conditions.
  - Resets or withholds identity when continuity cannot be maintained.
  - Does not establish formal individual identity.

- dolphin_adapter/observation_event_bridge.py
  - Connects diagnostic message observations and HP transitions.
  - Maintains bounded hidden-HP intervals.
  - Separates message candidates, boundaries and HP associations.
  - Does not authorize formal damage evidence.

- dolphin_adapter/observation_transaction.py
  - Provides transactional observation processing.
  - Uses locking and state checkpoints.
  - Restores tracker and event state on processing failure.
  - Does not implement persistent database transactions.

#### Node.js validation and strategy layer

- dolphin_adapter/observation_input.cjs
  - Validates the common observation schema in Node.js.
  - Provides parsing and copying interfaces.
  - Rejects unauthorized evidence and invalid safety metadata.

- dolphin_adapter/observation_transport.cjs
  - Implements strict JSON transport validation.
  - Rejects duplicate keys, prohibited properties and malformed UTF-8.
  - Enforces input size, depth and node-count limits.

- dolphin_adapter/observation_strategy_input.cjs
  - Prepares diagnostic strategy inputs.
  - Rejects unsupported screens and unavailable current HP.
  - Separates observation availability from execution readiness.

- dolphin_adapter/observation_hp_strategy.cjs
  - Builds bounded HP scenarios.
  - Evaluates sampled HP assumptions.
  - Withholds a candidate when sampled actions disagree.

- dolphin_adapter/observation_strategy_bridge.cjs
  - Connects diagnostic inputs to existing offline AI evaluation.
  - Copies saved session and team context.
  - Validates context and scenario compatibility.
  - Does not invoke the existing command-line execution entry point.

- dolphin_adapter/observation_strategy_fallback.cjs
  - Determines diagnostic hold and review requirements.
  - Performs capture-context checks before offline evaluation.
  - Does not automatically retry, recapture or execute an action.

- dolphin_adapter/observation_strategy_result_guard.cjs
  - Validates strategy result structure and consistency.
  - Checks scenario counts, sampled action agreement and candidate scores.
  - Rejects unauthorized result metadata.

- dolphin_adapter/observation_strategy_gateway.cjs
  - Exposes the guarded diagnostic strategy interface.
  - Copies input and context before asynchronous evaluation.
  - Validates fallback results.
  - Projects approved diagnostic fields only.
  - Returns safe-stop results on detected failures.

### 4. Observation schema

Schema version: 1.

Observation mode: diagnostic_observation.

Primary groups:

- capture
- screen
- own
- enemy
- message
- diagnostics
- diagnostic_only
- formal_evidence
- safety flags

Capture fields:

- battle_id
- stream_id
- sequence
- image_sha256
- continuity_confirmed

The image fingerprint identifies supplied image content.

It does not authenticate the image source or prove live Dolphin capture provenance.

Own Pokemon fields:

- species
- current_hp
- max_hp

Enemy Pokemon fields:

- species
- subject_id
- appearance_id
- current_hp_range
- last_available_reference
- reference_is_stale

Message fields:

- actor_candidate
- move_candidate
- message_candidate

Diagnostic fields:

- hp_change
- temporal_association

The envelope is diagnostic only.

Formal evidence must remain null.

### 5. Observation safety contract

The following flags remain false:

- capture_provenance_verified
- continuity_verified
- identity_verified
- recognition_calibrated
- hp_calibrated
- event_coverage_confirmed
- formal_evidence_authorized
- probability_update_authorized
- formal_candidate_elimination_authorized
- usable_for_inference
- execution_authorized
- ready_for_execution

Diagnostic metadata must not be interpreted as verified battle evidence.

Caller-supplied continuity is not proof of actual continuity.

Matching species names do not prove individual identity.

Image recognition candidates do not establish formal event coverage.

### 6. HP observation rules

Current HP and historical HP references are distinct.

A historical reference must not be substituted for current enemy HP.

Supported HP observation screens include battle_command and battle_move.

Message recognition and unsupported screen states can prevent current HP availability.

Own HP requires valid numerical observations.

Enemy HP is represented as a diagnostic percentage range.

The percentage range is not a calibrated actual HP measurement.

A range that does not exclude zero HP is not suitable for ordinary strategy evaluation.

The current HP range must be available before a diagnostic action candidate can be produced.

### 7. Temporal observation management

Observation records are associated with a battle and stream.

Sequence values must increase.

Adjacent records may be linked only under the configured continuity and identity conditions.

Reference age and history size are bounded.

Identity candidates can be reset after discontinuity or unsupported observations.

A diagnostic appearance episode is not a verified persistent Pokemon identifier.

Hidden HP intervals may produce diagnostic transition information.

No formal damage attribution is authorized by BI009.

Saved image regression data is not treated as a continuous live capture stream.

### 8. Transaction behavior

Transactional observation processing protects tracker and event state.

Processing uses in-memory checkpoints and locking.

If a processing operation fails, affected in-memory state is restored.

The implementation does not guarantee recovery after process termination or power loss.

Persistent transaction durability is outside BI009.

### 9. Python and Node.js transport contract

The Node.js transport boundary accepts JSON text or Buffer input.

Configured limits:

- Maximum input bytes: 65536.
- Maximum JSON nesting depth: 16.
- Maximum JSON nodes: 4096.
- Maximum safe integer: 9007199254740991.

Strict transport rejects:

- Invalid JSON.
- Duplicate decoded property names.
- Invalid UTF-8.
- Prohibited prototype-related properties.
- Invalid integer representations for integer fields.
- Unsafe integer values.
- Non-finite numerical values.
- Resource limit violations.
- Invalid observation schema.
- Unauthorized safety metadata.

Direct object validation and strict serialized transport are different interfaces.

Untrusted serialized observations should use the strict transport boundary.

Cross-language compatibility has been tested with synthetic cases and saved image observations.

This does not prove compatibility for every possible floating-point or Unicode edge case.

### 10. Offline strategy context

The supported strategy evaluation context is:

    offline_diagnostic_fixture

The context contains saved session data, team data and capture metadata.

The capture metadata used for evaluation includes:

- battle_id
- stream_id
- sequence
- image_sha256

The fallback performs a capture-context precheck before invoking offline evaluation.

Missing or mismatched required capture fields result in a held diagnostic response.

The existing bridge also checks context compatibility.

Matching metadata does not establish actual live capture provenance.

Live execution and formal inference contexts are not authorized.

### 11. HP scenario evaluation

Maximum scenarios: 3.

The evaluator samples the lower bound, midpoint and upper bound of the diagnostic HP range.

Sampled percentages are converted to effective integer HP percentages.

Duplicate effective percentages are merged.

Each scenario uses a copied offline evaluation context.

The existing AI evaluates legal action candidates using the scenario assumption.

The result records diagnostic action information and finite scores.

A diagnostic candidate is available only when the required sampled actions agree.

Agreement includes action identity and action name.

Candidate score bounds describe sampled scores only.

Three-point sampling does not establish full-range robustness or optimality.

Integer rounding can affect boundary behavior.

### 12. Strategy fallback requirements

The fallback distinguishes diagnostic requirements including:

- safe_stop
- review_offline_context
- review_replacement_state
- wait_for_stable_screen
- review_screen_state
- revalidate_identity
- request_fresh_observation
- request_more_precise_hp_observation
- review_diagnostic_candidate

These requirements describe review or observation needs.

They are not commands to capture an image, retry evaluation or operate Dolphin.

Unsupported or invalid inputs are held.

HP-sensitive evaluation results do not authorize a candidate.

Exceptions and unsafe results are rejected or held.

### 13. Guarded strategy gateway

Public interface:

    resolveGuardedStrategy(input, context)

The gateway accepts a diagnostic observation and offline context.

Input Buffer and context are copied before asynchronous processing.

The gateway validates the prepared observation and fallback result.

Returned diagnostic candidates contain only approved action information:

- action
- name
- minimum_sampled_score
- maximum_sampled_score

Internal evaluation details, session and team objects are not exported as action commands.

A result_guard_passed value of true indicates the applicable result validation succeeded.

It is not an execution authorization.

A validated held evaluation may also pass the result guard.

All execution and formal inference authorization flags remain false.

### 14. Additional strategy safety metadata

The strategy layer retains false values for applicable flags including:

- posterior_update_authorized
- strategy_evaluation_authorized
- ready_for_ai
- recapture_authorized
- retry_authorized
- automatic_retry
- controller_operation_authorized
- live_context_verified
- context_binding_verified

Offline diagnostic evaluation is intentionally distinguished from authorization for production strategy execution.

No formal posterior update or candidate elimination is authorized.

### 15. Failure isolation

The gateway and its tests cover:

- Invalid observation input.
- Invalid offline context.
- Capture metadata mismatch.
- Evaluation exceptions.
- Malformed evaluation results.
- Unauthorized result flags.
- Partial scenario evaluation failure.
- HP-sensitive sampled actions.
- Asynchronous input mutation.
- Concurrent request isolation.
- Recovery after rejected requests.
- Repeated malformed and held inputs.

The context precheck prevents evaluator calls for tested invalid capture contexts.

The result guard prevents invalid results from becoming diagnostic action candidates.

Module mocking and instrumentation are restored after tests.

Saved session and team fixture contents are checked for preservation.

### 16. Test inventory

Python:

- tests/dolphin_observation_envelope_test.py
- tests/dolphin_observation_pipeline_test.py
- tests/dolphin_observation_session_test.py
- tests/dolphin_observation_identity_tracker_test.py
- tests/dolphin_observation_event_bridge_test.py
- tests/dolphin_observation_transaction_test.py
- tests/dolphin_observation_cross_language_test.py
- tests/dolphin_observation_transport_integration_test.py

Node.js:

- tests/dolphin_observation_input_test.cjs
- tests/dolphin_observation_transport_test.cjs
- tests/dolphin_observation_strategy_input_test.cjs
- tests/dolphin_observation_hp_strategy_test.cjs
- tests/dolphin_observation_strategy_bridge_test.cjs
- tests/dolphin_observation_strategy_fallback_test.cjs
- tests/dolphin_observation_strategy_integration_test.cjs
- tests/dolphin_observation_strategy_result_guard_test.cjs
- tests/dolphin_observation_strategy_gateway_test.cjs
- tests/dolphin_observation_execution_isolation_test.cjs
- tests/dolphin_observation_context_precheck_test.cjs
- tests/dolphin_observation_failure_isolation_test.cjs

### 17. Confirmed regression history

Results below are based on operator-provided execution logs.

BI009-2 through BI009-4:

- Saved image observations: 460.
- Cross-language synthetic cases: 115.
- Combined cross-language cases: 575.
- Accepted cases: 466.
- Rejected cases: 109.
- Validation disagreements: 0.
- Enemy current HP candidates: 89.
- Message image protection: 10/10.
- Strict transport deterministic round trips: 10000/10000.
- Strict transport assertions: 40092.

BI009-5:

- Real existing strategy AI connected in offline diagnostic mode.
- Sampled action agreement and disagreement paths tested.
- Held input evaluator bypass tested.
- Session and team fixture preservation tested.
- Automatic retry and recapture remain disabled.

BI009-6:

- Result guard structural mutation tests: 38.
- Result guard assertions: 10494.
- Gateway assertions: 12872.
- Execution isolation assertions: 11395.
- Monitored API entries: 88.
- Forbidden API attempts: 0 in the monitored test.
- Context precheck assertions: 14009.
- Invalid context cases: 16.
- Invalid context evaluator calls: 0.
- Concurrent context requests: 64.
- Invalid context stress repetitions: 10000.
- Failure isolation assertions: 356492.
- Exception recovery cycles: 100/100.
- Malformed result recovery cases: 10/10.
- Concurrent failure isolation requests: 64/64.
- Mixed malformed and held requests: 20000.
- Asynchronous input mutation isolation: PASS.
- Final real AI recovery: PASS.
- Module restoration: PASS.
- Session and team integrity: PASS.

BI009-6-D-FINAL:

- Regression suites: 12/12 PASS.
- Existing files preserved: 528/528.
- Elapsed seconds: 13.9071089.

BI009-7-A and BI009-7-A-R1:

- Python syntax checks: 14/14 PASS.
- Node.js syntax checks: 20/20 PASS.
- Node.js regression: 12/12 PASS.
- Initial Python test launch failed due to missing PYTHONPATH.
- Temporary PYTHONPATH correction resolved the launch failure.
- Python regression retry: 8/8 PASS.
- Combined regression: 20/20 PASS across two runs.
- Python retry elapsed seconds: 166.8349825.
- Protected files preserved: 532/532.
- Integrity failures: 0.
- Temporary environment restored.
- No implementation changes were required for the Python retry.

### 18. Final source audit

Audit report:

    BI009_7B_Final_Source_Audit_20261129_183728.txt

Collection results:

- Implementation files: 14/14.
- Test files: 20/20.
- Collected files: 34/34.
- Safety-related scan matches: 264.
- External reference scan matches: 0.
- Protected files preserved: 532/532.
- Unrelated Git entries preserved: 16.

The external reference scan covered the configured source directories and patterns.

Zero matches do not prove that every possible dynamic or external integration is absent.

Source collection and targeted review are complete for the recorded checks.

Exhaustive independent line-by-line review has not been completed.

The assistant has not independently rerun the complete local test environment.

Do not describe the audit as a formal security certification.

### 19. Known limitations

1. Live capture provenance is not authenticated.
2. Actual Pokemon identity continuity is not verified.
3. HP recognition and percentage ranges are not formally calibrated.
4. Diagnostic message recognition is not complete battle event coverage.
5. Three sampled HP points do not cover the full uncertainty range.
6. Offline fixture compatibility does not establish live battle state compatibility.
7. Strategy evaluation has no implemented cancellation or timeout guarantee.
8. A permanently pending evaluation may prevent a response.
9. API instrumentation is not an operating-system sandbox.
10. Native code and unmonitored APIs are outside the demonstrated isolation coverage.
11. In-memory transaction rollback does not provide crash durability.
12. Concurrent mock tests do not establish unrestricted real parallel AI safety.
13. Direct object validation is not a complete hostile-object security boundary.
14. Additional capture properties may require downstream validation.
15. Formal posterior inference remains disconnected.
16. Diagnostic action candidates must not be executed automatically.
17. Saved image tests do not establish continuous live recognition accuracy.
18. Existing battle AI performance and win rate are not established by BI009.
19. Full autonomous battle execution remains unverified.
20. Independent exhaustive source audit remains incomplete.

### 20. Operational restrictions

Until separately authorized and validated:

- Do not enable controller input from the diagnostic gateway.
- Do not automatically recapture or retry based on diagnostic requirements.
- Do not update production posterior state using diagnostic HP.
- Do not eliminate formal enemy build candidates using diagnostic observations.
- Do not treat sampled agreement as proof of the best action.
- Do not resume a completed battle using stale saved session data.
- Do not change production databases during diagnostic regression.
- Do not stage unrelated Pokemon knowledge history files.
- Do not use git add -A for the BI009 commit.

### 21. Reproduction environment

Repository:

    %USERPROFILE%\Documents\Project-UI-Pokemon

Branch:

    develop

Required runtime:

- Windows PowerShell.
- Existing Python environment with project dependencies.
- Existing Node.js environment with project dependencies.

Required saved fixtures:

    data/dolphin/live/next_turn_session.json
    data/dolphin/team_ai_input.json

Required saved image audit:

    Desktop\BI008_Message_Audit\integrated_observation_audit.json

Python regression requires the repository root on PYTHONPATH.

Set BI009_AUDIT_PATH to the saved image audit.

Set PYTHONDONTWRITEBYTECODE=1 during read-only regression.

Restore temporary environment variables after execution.

Do not invoke production battle operation entry points during regression.

### 22. Next development milestone

BI009-8-B:

- Validate the 34 approved source files.
- Validate the four updated management documents.
- Stage only those 38 approved files.
- Run staged diff validation.
- Confirm unrelated files remain unstaged.
- Commit the diagnostic observation and strategy gateway milestone.
- Push develop.
- Verify local and remote commit equality.

BI010 proposed scope:

- Integrate diagnostic observation contracts with strategic AI development.
- Review state compatibility and context binding.
- Add broader strategy fixtures and matchup coverage.
- Compare decision quality against existing AI baselines.
- Evaluate uncertainty-sensitive strategy decisions.
- Address evaluation timeout and cancellation requirements.
- Maintain separation between diagnostic and formal inference paths.

BI011 proposed scope:

- Persistence and documentation integration.
- Reproducible research records.
- Explicit evidence and authorization boundaries.

BI012 proposed scope:

- Separately guarded offline runtime integration.
- Live capture provenance and continuity validation.
- Controlled integration with existing battle execution safety gates.

These later milestones are planned work, not completed features.

### 23. Current handoff state

BI009 implementation: complete for the defined diagnostic scope.

BI009 regression: 20/20 PASS according to local execution records.

BI009 final source collection: complete.

BI009 exhaustive independent source review: incomplete.

BI009 documentation: updated by BI009-8-A, subject to successful document validation.

BI009 GitHub publication: pending BI009-8-B.

Real strategy AI: CONNECTED_OFFLINE.

Formal inference authorized: FALSE.

Posterior update authorized: FALSE.

Execution authorized: FALSE.

Dolphin operation: NONE for this milestone.

Controller input: NONE for this milestone.

The next operational step is document and source staging validation, not live battle execution.

## BI010-3-E-3 / ARCHIVE CHECKPOINT

### Checkpoint status

- Development branch: develop.
- Base commit: 1f698e64f7a62d6cbd29b8dc3ead1a62dd656d15.
- BI010-3-E-3-D: PASS.
- ARCHIVE-03-B-2: PASS.
- ARCHIVE-04 regression verification: PASS.
- Detailed specification: docs/BI010_STRATEGY_EVALUATION_SPEC.md.
- Production strategy replacement: not performed.
- Formal evidence authorization: false.
- Execution authorization: false.
- Dolphin/controller operation: not performed.

### Completed development

- Legal action inventory and diagnostic coverage tracking.
- Common strategic utility score.
- Conditional attack outcome scoring.
- Explicit terminal/residual resolution.
- Diagnostic attack inventory evaluation.
- Generation IV special move profile and power resolution.
- Variable-power and fixed-damage calculation.
- Effective speed integration.
- Conditional attack exchange prediction.
- Weighted enemy scenario scoring.

### Verified results

- Special move modules: 5/5.
- End-to-end integration cases: 320/320.
- Weighted scenario groups: 10/10.
- Deterministic integration replay: 3200/3200.
- Integration regression suites: 21/21.
- Post-archive regression suites: 21/21.
- Post-archive protected files: 1924/1924.
- Desktop archive verification: 20/20.
- Repository archive verification: 9/9.

### Archive policy

- Archive root: Documents/Project-UI-Pokemon_Archive.
- reports: historical source and audit reports.
- benchmarks: historical benchmark and diagnostic outputs.
- backups: historical checkpoints and pre-change backups.
- retired: future confirmed retired artifacts.
- manifests: archive records and SHA256 verification metadata.
- Desktop output is prohibited for future development reports.
- Do not remove dynamically referenced baseline logs.
- Preserve knowledge generation history and active data.
- Archive before removing any confirmed obsolete original.
- Verify archive extraction and SHA256 before removal.
- Preserve unrelated user files.

### Archive records

- manifests/ARCHIVE_02_20261129_214945.json
- manifests/ARCHIVE_03A_Dependency_Audit_20261129_215056.json
- manifests/ARCHIVE_03B_20261129_215305.json
- reports/BI007_BI010_reports_20261129_214945.zip
- benchmarks/BI007_BI010_benchmarks_20261129_214945.zip
- backups/Repository_backups_20261129_215305.zip
- benchmarks/Repository_benchmarks_20261129_215305.zip

### Next development

1. Integrate supported special attacks into the diagnostic action inventory.
2. Extend complex attack mechanics.
3. Implement status and support action evaluation.
4. Implement switch and position evaluation.
5. Calibrate common strategic score weights.
6. Extend uncertainty and opponent action prediction.
7. Run controlled battle benchmarks.
8. Verify safety before any production integration.

Do not interpret diagnostic test success as production authorization.
Do not replace the production AI at this checkpoint.

## BI010-3-E-4-A - Special attack inventory integration

### Scope and implementation

Added:

- src/strategic_special_attack_inventory.js
- tests/strategic_special_attack_inventory_test.js

The new diagnostic inventory uses the existing legal action
inventory and shared strategic utility evaluation.

Supported ordinary and special attacks are evaluated through
gen4_special_attack_score without replacing the existing
strategic_attack_inventory or production selection path.

Supported special mechanics:

- Gyro Ball
- Grass Knot
- Low Kick
- Hidden Power, including typed names
- Seismic Toss
- Night Shade
- Dragon Rage
- Sonic Boom

All four attack combinations are supported within the
existing conditional attack exchange coverage:

- simple_simple
- simple_special
- special_simple
- special_special

Legal action identity, slot, category, PP and ordering
are preserved.

Unsupported status moves, switches, team selection and
unsupported complex attacks remain in the inventory.

Positive-probability unresolved enemy scenarios prevent
the affected attack from receiving an evaluated score.
Zero-probability scenarios are excluded from evaluation.

An incomplete inventory must not produce a diagnostic
best action.

### Diagnostic API

evaluateSpecialAttackInventory(input)

Input fields:

- request
- own: {species, config}
- ownMoves
- scenarios
- weights (optional)

The evaluator reuses the existing common strategic
score and default weights.

Attack metrics include expected own and enemy HP,
HP loss, KO probabilities, firstChance, scenario count,
attack combinations and residual modes.

Scenario probabilities and state contexts are supplied
by the caller. They are not automatically inferred.

### Input binding

BI010-3-E-4-A-2 introduced validation of:

- Active Pokemon identity and species.
- Level.
- Current and maximum HP.
- Move count and slot identity.
- PP, maximum PP and disabled flags.
- Scenario probability and allowed input fields.

BI010-3-E-4-A-3 identified three additional binding gaps:

- Request-only status differences.
- Own-configuration-only status differences.
- Side move list differences.

BI010-3-E-4-A-4 added:

- Exact major status agreement.
- Validation of supported status identifiers.
- Optional side move list agreement.
- Move name and move ID agreement.
- Generic and typed Hidden Power alias comparison
  using IV-derived type.

Contradictory inputs are rejected before supported
attack evaluation.

Invalid individual attack calculations remain isolated
as failed inventory entries when appropriate.

Optional side move metadata may be omitted in
diagnostic fixtures. Transformed or otherwise changed
move configurations may require a future dedicated
binding policy.

This binding does not establish move learnset legality,
complete battle state validity or formal observation
authority.

### Verification history

BI010-3-E-4-A-1:

- Ordinary attack compatibility: 24/24 identical.
- Move classification audit: 12 cases.
- No source changes.

BI010-3-E-4-A-2:

- New integration module and test.
- Syntax validation: 2/2.
- Supported move names: 9/9.
- Attack combinations: 4/4.
- Legacy compatibility: 6/6.
- Invalid inputs: 20/20.
- Concurrent evaluations: 32/32.
- Reproducibility: 200/200.
- Existing regression suites: 21/21.
- Protected files: 1982/1982.

BI010-3-E-4-A-3:

- Integrated scenario matrix: 48/48.
- Individual attack evaluations: 160/160.
- Attack combinations: 4/4.
- Complete inventories: 16/16.
- Incomplete inventories: 32/32.
- Scenario uncertainty cases: 5/5.
- Switch retention: PASS.
- Deterministic tie break: PASS.
- Matrix reproducibility: 48/48.
- Mean matrix evaluation time: 1.303504 ms.
- Protected files: 1984/1984.
- Three input binding gaps identified.

The timing value applies only to the tested diagnostic
matrix and is not a full battle AI latency benchmark.

BI010-3-E-4-A-4:

- Binding rejection cases: 14/14.
- Valid binding compatibility: 8/8.
- Status binding: PASS.
- Side move binding: PASS.
- Move name and ID binding: PASS.
- Hidden Power alias binding: PASS.
- Failure recovery: PASS.
- Existing integration test: PASS.
- Targeted regression suites: 4/4.
- Protected files: 1982/1982.

### Safety boundary

The integrated evaluation remains diagnostic-only.

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false

A successful diagnostic evaluation does not authorize
battle execution or production action selection.

Existing production agents, execution gateways,
Dolphin input handling and persistent inference
mechanisms have not been modified by this integration.

### Remaining limitations

The following remain outside the completed scope:

- Explosion and Self-Destruct.
- Recoil, drain and other HP-changing attack effects.
- Conditional attack success and action dependencies.
- Complete secondary effect and critical-hit resolution.
- Complete status action prevention and residual timing.
- Complete move legality and transient move-state binding.
- Status and support action scoring.
- Switch and position evaluation.
- Automatically inferred opponent scenario probabilities.
- Strategic utility weight calibration.
- Production integration and controlled battle benchmarks.

The special attack inventory integration is complete
within its tested diagnostic scope, not the complete
battle strategy AI.

## ARCHIVE-06 - Additional Desktop cleanup

Recorded from the previously completed ARCHIVE-06
operation and its user-provided verification results.

- Archived top-level items: 11/11.
- Internal files: 96.
- Internal directories: 11.
- Original size: approximately 25.873 MiB.
- Archived size: approximately 23.616 MiB.
- Archive restoration and SHA256 verification: PASS.
- Unrelated Desktop files preserved.
- Repository HEAD and Git status unchanged.

Archive root:

Documents/Project-UI-Pokemon_Archive

Archive:

reports/Desktop_remaining_BI006E_BI009_20261129_220047.zip

Manifest:

manifests/ARCHIVE_06_20261129_220047.json

This operation was completed after the previous Git
checkpoint. This section records that earlier result;
it does not represent a new archive operation.

Future development reports must not be written to
the Desktop.

## Next development - BI010-3-E-4-B

Audit and implement self-fainting attack mechanics,
starting with Gen 4 Explosion and Self-Destruct.

Required considerations:

- Generation-specific damage mechanics.
- Type and ability immunity.
- Damp and move prevention.
- Accuracy and action order.
- Fainting of the attacker.
- Opponent survival and fainting.
- Remaining party counts.
- Battle termination and residual processing.
- Replacement requirements.
- Compatibility with shared strategic utility.
- Unsupported conditions and incomplete evaluation.

Audit actual existing source and reference behavior
before implementing new mechanics.

Do not modify production selection or enable execution.

### Development procedure

- Minimize PowerShell paste operations.
- Automate complete source changes and validation.
- Do not require manual source replacements.
- Preserve unrelated and previously approved files.
- Validate exact patch anchors before writing.
- Use byte backups for modified source files.
- Check external command exit codes.
- Verify syntax, regression and deterministic behavior.
- Preserve all 16 knowledge generation history files.
- Archive obsolete material only after restoration
  and SHA256 verification.
- Commit only explicitly approved paths.
- Verify actual remote HEAD after pushing.
- Do not use force push or broad destructive cleanup.

## BI010-3-E-4-B - Self-faint attack development checkpoint

### Session checkpoint

Development date: 2026-11-29.

The previous special attack inventory integration
BI010-3-E-4-A is complete and saved.

Previous confirmed commit:

279a569a1f5f5fc4513226e4b2d3669afd1c43bd

This checkpoint saves the completed B-1 and B-2
work without implementing B-3.

### BI010-3-E-4-B-1 - Reference behavior audit

Audited Gen 4 Explosion and Self-Destruct using
Pokemon Showdown and @smogon/calc.

Verification:

- Move metadata: 2 cases.
- Conditional damage calculations: 12 cases.
- Reference battle scenarios: 16.
- Reference battles: 152.
- Noncritical damage comparisons: 16/16.
- Damage mismatches: 0.
- Protected audit files: 27/27.

Observed reference behavior:

- Explosion has base power 250.
- Self-Destruct has base power 200.
- Gen 4 damage calculation includes the
  generation-specific defense reduction.
- Successful execution causes user fainting.
- Ghost immunity does not prevent user fainting.
- Protect does not prevent user fainting.
- Missing the target does not prevent user fainting.
- Damp prevents execution and user fainting.
- Mold Breaker bypasses opposing Damp in the
  tested reference behavior.
- Focus Sash can preserve the target at one HP.
- A user fainted before its action cannot execute.
- An unavailable target can prevent execution.
- When both sides select Explosion, the surviving
  second actor does not necessarily self-faint
  after the first actor has fainted.

The damage calculator alone cannot determine
whether a self-fainting move is executable.

In the tested gen4customgame reference:

- Both active Pokemon faint with reserves:
  battle continues.
- Only own side has reserves:
  own side wins.
- Only enemy side has reserves:
  enemy side wins.
- Both final Pokemon faint:
  tie.

These observations do not establish the exact
Battle Revolution cartridge or tournament rule
for simultaneous final fainting.

### BI010-3-E-4-B-2 - Conditional action implementation

Added:

- src/gen4_self_faint_action.js
- tests/gen4_self_faint_action_test.js

Exports:

- SUPPORTED
- predictSelfFaintAction(input)

Supported move IDs:

- explosion
- selfdestruct

Input:

- own: {species, config}
- enemy: {species, config}
- move
- canAct
- targetProtected
- hitChance

Pokemon configuration includes level, current HP,
ability, item and optional supported stat fields.

The module validates species, generation,
move identity, HP, ability, item, nature,
major status, IVs, EVs and stat boosts.

Input objects are cloned before evaluation.

The action resolver distinguishes:

- user_already_fainted
- action_prevented
- no_target
- blocked_damp
- protected
- miss
- immune_or_zero_damage
- hit
- focus_sash_survival

Focus Band with a potentially lethal hit returns:

- status: held
- reason: focus_band_resolution_pending

No fabricated score is returned for held actions.

Existing predictDamage and damageDistribution
are reused.

Outputs include:

- Conditional outcome probabilities.
- Own and enemy remaining HP.
- Enemy damage.
- Self-faint probability.
- Enemy KO probability.
- Consumed enemy item.
- Faint ordering.
- Raw damage range.
- Whether damage was calculated.

This module resolves one conditional action,
not a complete battle turn.

### Verification

BI010-3-E-4-B-2 completed:

- New source module: 1/1.
- New test module: 1/1.
- Syntax validation: 2/2.
- Reference damage ranges: 10/10.
- Explosion mechanics: 15/15.
- Self-Destruct mechanics: 15/15.
- Conditional mechanics: 30/30.
- Invalid inputs: 24/24.
- Deterministic repetitions: 600/600.
- Targeted regression suites: 6/6.
- Protected files: 1984/1984.
- Target file preservation: PASS.
- Knowledge history: 16/16 preserved.
- Existing source modification: NONE.
- Production modification: NONE.
- Dolphin operation: NONE.

### Diagnostic safety boundary

The module remains diagnostic-only.

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false
- turnOutcomeCalculated: false
- battleResultCalculated: false

No production selection or execution authority
is granted by successful conditional evaluation.

### Known limitations and integration requirements

Action prevention, protection and hit probability
are supplied explicitly by the caller.

Ability and item inputs assume effective states.

The current module does not accept field context.

The following require additional handling before
general turn integration:

- Weather and screens.
- Substitute.
- Ability suppression.
- Item suppression.
- Critical hits.
- Accuracy and evasion derivation.
- Status-dependent action prevention.
- Focus Band probability.
- Other unsupported damage modifiers.

Unsupported or uncertain conditions must not
silently produce fully evaluated turn outcomes.

Audit whether the reported action faint order
is sufficient for downstream terminal rules.

Enemy KO probability currently includes an
already-fainted target in no-target outcomes.
Distinguish pre-existing fainting from newly
caused KO when integrating strategic scoring.

Review the immunity and miss classification
when hitChance is less than one.

### NEXT: BI010-3-E-4-B-3

Status: design reviewed; implementation not started.

Implement conditional attack exchange with at
least one self-fainting attack.

Required combinations:

- Ordinary attack versus self-faint attack.
- Self-faint attack versus ordinary attack.
- Special attack versus self-faint attack.
- Self-faint attack versus special attack.
- Self-faint attack versus self-faint attack.

Reuse existing Gen 4 action order, speed,
ordinary damage and special damage foundations.

Required processing:

1. Resolve action order and its probability.
2. Resolve the first actor's action.
3. Update both active Pokemon HP and item state.
4. Determine whether the second actor can act.
5. Determine whether a valid target remains.
6. Recalculate the second action from the
   updated state where necessary.
7. Aggregate conditional outcome probabilities.

Do not execute the second attack against an
unavailable target.

Do not reuse stale full-HP item activation
conditions after damage has been applied.

Preserve incomplete evaluation when unsupported
conditions remain.

Inspect existing source before implementing.

### Remaining B-series development

B-1: Reference audit - COMPLETE.
B-2: Conditional action foundation - COMPLETE.
B-3: Attack exchange - NEXT.
B-4: Remaining party counts, battle termination,
     residual processing and replacement.
B-5: Shared strategic utility integration.
B-6: Legal action inventory integration.
B-7: Integrated verification and GitHub save.

B-3 through B-7 remain incomplete.

### Broader remaining development

- Other complex attack mechanics.
- Recoil and draining moves.
- Conditional attack success.
- Status and support action evaluation.
- Switch and position evaluation.
- Opponent scenario prediction integration.
- Uncertainty handling.
- Multi-turn strategic search.
- Strategic utility calibration.
- Controlled AI battle benchmarks.
- Production selection integration.
- Dolphin observation and execution integration.

The existing diagnostic foundations do not
constitute a complete production strategy AI.

### Development workflow requirements

The user executes Windows PowerShell commands
and returns their results.

- Minimize paste operations.
- Combine related work into one executable block.
- Do not require manual source edits.
- Inspect actual source before implementation.
- Prefer GitHub source inspection when available.
- Use exact repository and branch checkpoints.
- Use explicit approved file paths.
- Check external command exit codes.
- Use UTF-8 without BOM.
- Check patch anchors and file collisions.
- Back up modified files before writing.
- Preserve unrelated files using SHA256 checks.
- Roll back only changes introduced by the step.
- Preserve all 16 knowledge history files.
- Avoid repeated confirmation of completed work.
- Continue directly after successful verification.
- Commit only explicitly approved files.
- Verify remote HEAD after pushing.
- Do not use git add . or git add -A.
- Do not use destructive repository cleanup.
- Do not use force push.
- Do not write reports to the Desktop.
- Use the existing Documents archive location.
- Do not modify production execution or persistent
  inference data without explicit authorization.
- Do not operate Dolphin during diagnostic work.

At the next session, verify the latest saved
checkpoint and resume B-3.

Do not repeat B-1 or B-2 unless a specific
regression or unresolved defect requires it.

## BI010-3-E-4-B-3 - Conditional self-faint attack exchange

### Checkpoint

B-1 and B-2 remain complete and preserved.

Previous saved commit:

72b386d8b93a94ebd2e586fd03d54232633faa57

B-3 implementation and verification are complete
within the restricted diagnostic scope.

### Added files

- src/gen4_self_faint_attack_turn.js
- src/gen4_self_faint_turn_adapter.js
- tests/gen4_self_faint_attack_turn_test.js
- tests/gen4_self_faint_turn_adapter_test.js
- tests/gen4_self_faint_turn_reference_test.js

No previously existing source module was replaced.

### B-3-1 - Existing interface audit

Reviewed the existing Generation IV calculation
foundations before implementing the exchange.

Reused foundations include:

- predictOrderGen4
- predictDamage
- predictSpecialDamageWithSpeed
- predictSelfFaintAction
- isSimpleAttack

The existing static attack exchange evaluator was
not used as a substitute for state-dependent
second-action recalculation.

### B-3-2 - Conditional probability exchange core

Module:

src/gen4_self_faint_attack_turn.js

Export:

evaluateConditionalAttackExchange(input, resolveAction)

Input:

- own: species and configuration
- enemy: species and configuration
- ownMove
- enemyMove
- firstChance
- maxBranches, optional

The action resolver receives actor-oriented state.

Processing:

1. Expand the action-order probability.
2. Resolve the first action.
3. Validate the conditional outcome distribution.
4. Update both active Pokemon HP.
5. Remove consumed target items.
6. Determine whether the second actor remains alive.
7. Determine whether a valid target remains.
8. Resolve the second action using updated state.
9. Multiply conditional branch probabilities.
10. Aggregate complete exchange outcomes.

The second resolver is not invoked when the actor
has already fainted or the target is unavailable.

Action records distinguish:

- user_already_fainted
- no_target
- evaluated action reasons

Faint ordering is mapped from actor-oriented
coordinates to the original own/enemy coordinates.

The core validates HP changes, probabilities,
faint order, consumed item identity and branch
budget.

An unresolved positive-probability branch holds
the complete exchange.

Partial probability distributions must not be
presented as completed evaluations.

Inputs and resolver states are isolated.

Verification:

- Core tests: 18/18.
- Deterministic repetitions: 300/300.
- Targeted regression suites: 6/6.
- Protected tracked files: 619/619.

### B-3-3 - Generation IV calculation adapter

Module:

src/gen4_self_faint_turn_adapter.js

Export:

predictSelfFaintAttackTurn(input)

Input:

- own: {species, config}
- enemy: {species, config}
- ownMove
- enemyMove
- ownCondition
- enemyCondition
- trickRoom, optional
- maxBranches, optional

Action condition:

- canAct: boolean
- targetProtected: boolean
- hitChance: number between zero and one

Action conditions and hit probability are
explicitly supplied by the caller.

The adapter derives action order from the
existing Generation IV speed/order module.

External order and damage overrides are rejected.

Supported attack combinations:

- ordinary_vs_self_faint
- self_faint_vs_ordinary
- special_vs_self_faint
- self_faint_vs_special
- self_faint_vs_self_faint

Special refers to individual calculation mechanics,
not the physical/special damage category.

The self-faint action resolver is reused for
Explosion and Self-Destruct.

Ordinary and special damage calculations are
recomputed from the branch-specific state.

Focus Sash survival is evaluated using the current
target HP and maximum HP.

A consumed Focus Sash is removed before any
subsequent action calculation.

The adapter uses a restricted item and ability
allowlist.

Unsupported status, field context, items, abilities
and state-changing ordinary attacks are not
silently treated as fully evaluated actions.

Verification:

- Adapter tests: 24/24.
- Deterministic repetitions: 200/200.
- Targeted regression suites: 7/7.
- Protected files: 621/621.

### B-3-4 - Independent reference comparison

Reference engine:

Pokemon Showdown gen4customgame.

The initial reference matrix evaluated nine of
ten scenarios.

Results:

- Reference battles: 288.
- Noncritical comparisons: 271/271 matched.
- Critical exclusions: 17.
- Mismatches: 0.
- Held scenarios: 1.

The held fixture used Brick Break.

The existing isSimpleAttack classification accepted
Brick Break, but the adapter correctly rejected
its onTryHit callback.

The wall-removal mechanic is outside the current
restricted ordinary attack coverage.

The reference fixture was corrected to:

Metagross Earthquake versus Golem Explosion.

No source restriction was removed to make the
reference comparison pass.

Additional reference results:

- Reference battles: 32/32.
- Noncritical comparisons: 29/29 matched.
- Critical exclusions: 3.
- Second action executed: 29.
- Mismatches: 0.

Combined reference results:

- Scenarios: 10/10.
- Attack combinations: 5/5.
- Reference battles: 320/320.
- Noncritical comparisons: 300/300 matched.
- Critical exclusions: 20.
- Mismatches: 0.

These results establish sampled outcome support
agreement, not exact probability calibration.

### B-3-5 - Persistent reference regression

Added:

tests/gen4_self_faint_turn_reference_test.js

The reference regression independently reruns
all ten scenarios using deterministic seeds.

Scenarios:

- Ordinary attack first.
- Self-faint attack first.
- Fixed damage first.
- Self-faint versus fixed damage.
- Self-faint versus self-faint.
- Ghost immunity.
- Target Focus Sash.
- Focus Sash followed by Explosion.
- Damp.
- Equal-speed action order.

The comparison checks:

- Remaining own HP.
- Remaining enemy HP.
- Remaining own item.
- Remaining enemy item.
- First actor.
- Faint order.
- Actual executed actor sequence.

Critical-hit trials are explicitly excluded
from the current noncritical comparison.

Persistent regression results:

- Reference scenarios: 10/10.
- Attack combinations: 5/5.
- Reference battles: 320/320.
- Noncritical comparisons: 300/300 matched.
- Critical exclusions: 20.
- Mismatches: 0.
- Second action executed: 117.
- Second action prevented: 183.
- Focus Sash consumption observed: 56.
- Damp blocked comparisons: 29.
- Deterministic reference checks: 200/200.
- Syntax validation: 5/5.
- Existing regression suites: 8/8.
- Expanded protected files: 1990/1990.
- Knowledge history candidates: 17/17 preserved.
- Unexpected new files: none.

The expanded protection includes tracked and
untracked repository files, excluding dependency
directories, Git internals and reparse points.

### Diagnostic output and authority

The exchange exposes branch-specific HP, items,
action records, faint order and probabilities.

Aggregated metrics include:

- expectedOwnHP
- expectedEnemyHP
- ownKOChance
- enemyKOChance
- bothKOChance
- probabilitySum

Held exchanges must not receive fabricated scores.

Safety flags remain:

- diagnosticOnly: true
- executionAuthorized: false
- formalEvidenceAuthorized: false
- productionSelectionAuthorized: false
- turnOutcomeCalculated: false
- battleResultCalculated: false
- residualCalculated: false

Attack exchange completion does not establish
complete battle-turn resolution.

No production agent, Dolphin input handling or
persistent inference data was modified.

### Known limitations

The current adapter is intentionally restricted.

Remaining limitations include:

- Critical-hit probability and damage.
- Derived accuracy and evasion.
- Status-dependent action prevention.
- Weather and screen context.
- Substitute.
- Ability and item suppression.
- Focus Band probability.
- Recoil and draining attacks.
- State-changing attack effects.
- Complete move and ability legality.
- Complete item and ability coverage.
- Transient battle-state binding.
- Remaining party counts.
- Terminal battle result.
- Residual damage and recovery.
- Replacement requirements.
- Strategic utility integration.

Some unit-test fixtures use synthetic ability
and species combinations to isolate mechanics.

The custom-game reference does not establish
complete competitive team legality.

The restricted ability/item allowlist and ordinary
move callback checks are not proof of exhaustive
mechanics coverage.

Protection and action availability are supplied
conditions, not independently inferred observations.

The reference test compares sampled outcomes
against the predicted distribution support.

It does not prove the exact frequency of every
damage roll or action-order outcome.

The tested Showdown simultaneous-faint behavior
does not establish the exact Battle Revolution
cartridge or tournament rule.

### NEXT: BI010-3-E-4-B-4

Implement remaining-party and terminal-state
resolution for self-faint attack exchanges.

Begin with a read-only audit of the existing
attack_residual_resolution module and its tests.

Reuse existing terminal and residual foundations
where the interfaces and semantics are compatible.

Required considerations:

1. Explicit own and enemy remaining party counts.
2. Distinction between active and reserve Pokemon.
3. First and second action fainting.
4. Both active Pokemon fainting.
5. Battle termination before residual processing.
6. Residual damage and recovery ordering.
7. Replacement requirements.
8. Unknown or unsupported terminal rules.
9. Explicit separation of reference-engine rules
   and Battle Revolution-specific rules.
10. Preservation of branch probabilities.

Do not assume that simultaneous final fainting
always has the same result in every ruleset.

Do not repeat completed B-1, B-2 or B-3 work
without a specific regression or defect.

### Remaining B-series development

- B-1: COMPLETE.
- B-2: COMPLETE.
- B-3: COMPLETE within restricted diagnostic scope.
- B-4: NEXT.
- B-5: Shared strategic utility integration.
- B-6: Legal action inventory integration.
- B-7: Integrated verification and GitHub save.

### Development procedure

- Inspect existing source before implementation.
- Reuse existing verified calculation foundations.
- Minimize PowerShell paste operations.
- Combine related work and validation.
- Do not require manual source replacement.
- Validate exact checkpoints and patch anchors.
- Preserve unrelated files and knowledge history.
- Back up modified files before writing.
- Use UTF-8 without BOM.
- Verify external command exit codes.
- Verify syntax and deterministic behavior.
- Run targeted regression suites.
- Verify SHA256 protection.
- Roll back only step-specific changes.
- Commit only explicitly approved paths.
- Verify remote HEAD after pushing.
- Do not use force push or destructive cleanup.
- Do not write development reports to Desktop.
- Use the existing Documents archive location.
- Do not modify production execution or persistent
  inference data without explicit authorization.
- Do not operate Dolphin during diagnostic work.

## B-4 Interim Development Checkpoint

Checkpoint ID: B-4-INTERIM-CHECKPOINT-20261206

Date: 2026-12-06

### 1. Checkpoint status

This checkpoint records the accumulated diagnostic Gen 4
residual-mechanics development following the completed
BI010-3-E-4-B-3 self-faint attack exchange checkpoint.

Base branch: develop

Base commit:
0a1fb08cf7f44c254bc81e4b772bc50a4c4d0a78

The current checkpoint is an intermediate development save.
It is not a declaration that all B-4 mechanics are complete.

The implementation and test files listed in this checkpoint
were pending at the time of documentation generation.

Git commit and remote publication require separate verification.

### 2. Verified development inventory

- New diagnostic source files: 23.
- New persistent test files: 41.
- Total pending development files: 64.
- Source and test syntax checks: 64/64 PASS.
- Pending test suites: 41/41 PASS.
- Existing regression suites: 7/7 PASS.
- Total test suites: 48/48 PASS.
- Test suite failures: 0.
- Existing production dependency scan hits: 0.
- Source interface audits: 23/23 PASS.
- Test coverage audits: 41/41 PASS.
- Documentation baseline audits: 4/4 PASS.
- Protected repository files before documentation: 2055.
- Knowledge files preserved: 30/30.
- Local and remote base HEAD alignment: PASS.

These results were reported by B-4-INTERIM-SAVE-1 and
B-4-INTERIM-SAVE-2-A.

The source and test inventory below records the actual files
and SHA256 hashes present during documentation generation.

### 3. Development architecture

The B-4 work extends the diagnostic battle-mechanics layer
rather than replacing the existing production decision engine.

The development separates:

1. Attack exchange completion.
2. Terminal-state assessment.
3. Remaining-party and replacement requirements.
4. Residual event scheduling.
5. Individual residual effect calculation.
6. Residual ordering and state projection.
7. Berry eligibility and effect calculation.
8. Confirmed state transitions.
9. Reference comparisons and persistent regression tests.

These boundaries must remain separate unless a subsequent
integration step explicitly establishes their compatibility.

A diagnostic result is not an observed battle event.
A predicted state is not confirmed live battle information.
A reference-supported outcome is not automatically authorized
for production action selection.

### 4. Terminal and residual processing

The accumulated B-4 development includes diagnostic terminal
assessment and residual scheduling infrastructure.

The scheduler distinguishes individual events from atomic
events and must not continue applying ordinary residual
events to a branch after a terminal result has been reached.

The implementation includes development modules for:

- Terminal-state assessment after attack exchange.
- Weather-related residual processing.
- Burn, poison and toxic residual processing.
- Held-item residual effects.
- Flame Orb and Toxic Orb effects.
- Ingrain and Aqua Ring recovery.
- Leech Seed damage and recovery.
- Binding damage and duration management.
- Residual handler ordering.
- Residual Update boundary integration.
- Embargo-related residual handling.
- Ability-suppression compatibility.

The exact supported inputs and hold conditions are defined
by the individual source modules.

Do not infer complete mechanic coverage from this inventory.

Unknown or unsupported state must remain explicitly unresolved.
Do not silently substitute an assumed ability, item, duration,
remaining-party count, or event order.

### 5. Binding mechanics

Binding development includes damage calculation, duration
distribution, application, reapplication, switch restriction,
and lifecycle reconciliation.

Covered binding move identifiers include:

- bind
- wrap
- firespin
- whirlpool
- sandtomb
- magmastorm

The development distinguishes the binding source's identity
from species identity.

A same-species replacement must not be treated as the same
battle member.

Binding duration and source activity are separate state
requirements.

The diagnostic switch lifecycle boundary must not be confused
with exact internal Showdown event timing.

The implementation must not claim complete switch legality
from binding restriction alone.

Persistent reference coverage includes basic mechanics,
duration, switching, reapplication, lifecycle, and combined
residual interactions.

### 6. Berry mechanics

Berry processing is separated into eligibility, effect
calculation, and state/update-boundary integration.

The diagnostic development includes:

- HP recovery berries.
- Major-status recovery berries.
- Confusion-related recovery.
- Pinch stat-boost berries.
- Critical-rate and random-stat effects where supported.
- Item suppression and ability compatibility.
- Berry consumption boundaries.
- Confusion lifecycle handling.

Eligibility does not by itself establish successful
consumption or completed effect application.

Recovery amount calculation must remain distinct from
actual state mutation.

Confusion requests must remain distinct from successful
confusion application and subsequent confusion resolution.

Special-trigger berries must not be treated as ordinary
HP-threshold Update berries without separate verification.

The actual supported berry inventory and event boundaries
are defined by the corresponding source modules and tests.

### 7. Residual ordering and Update boundaries

The diagnostic implementation distinguishes residual
processing from subsequent Update handling.

Berry activation must not be inserted after every individual
HP change without evidence supporting that boundary.

Weather, continuous recovery, held-item recovery, status
damage, binding damage, and orb processing must retain
their verified ordering relationships.

Individual-event ordering and atomic-event handling must
remain distinguishable.

Where exact ordering probabilities are unavailable, do not
invent a probability distribution merely to obtain a
numerical prediction.

Terminal checks, fainted-target handling, replacement
requirements, and post-residual Update handling must be
explicitly represented.

### 8. Validation scope and limitations

The completed tests establish the tested behavior of the
diagnostic modules and their tested reference scenarios.

Showdown reference agreement is not independent validation
against a Generation IV cartridge or Pokemon Battle
Revolution.

Independent cartridge validation: NOT COMPLETED.

Dolphin operation during this checkpoint: NONE.

Production integration: NOT AUTHORIZED.

The following must not be inferred from this checkpoint:

- Complete B-4 mechanics coverage.
- Complete ability coverage.
- Complete held-item coverage.
- Complete volatile-condition coverage.
- Complete event-order probability calibration.
- Complete switch legality.
- Complete turn-outcome prediction.
- Complete battle-result prediction.
- Authorization to execute Dolphin input.
- Authorization to create formal live battle evidence.
- Authorization to modify production action selection.

Existing diagnostic authorization flags must be preserved.

A later integration step must verify every required state
field and adapter boundary before production use.

### 9. Development workflow

The established development workflow remains mandatory:

1. Verify the current branch and saved checkpoint.
2. Inspect existing implementation before creating modules.
3. Reuse existing validated functions where compatible.
4. Avoid duplicate implementation and duplicate test files.
5. Begin each uncertain mechanic with read-only investigation.
6. Validate reference behavior before implementation.
7. Implement narrowly scoped diagnostic functionality.
8. Preserve explicit unsupported-state handling.
9. Add deterministic tests and persistent reference tests.
10. Run relevant existing regression suites.
11. Protect all unrelated repository files by SHA256.
12. Back up approved existing files before modifying them.
13. Restrict rollback to files modified by the current step.
14. Do not overwrite existing knowledge or development history.
15. Use explicit file inventories for staging and commits.
16. Verify local and remote commit alignment after publication.

PowerShell operations should be consolidated where practical
to reduce manual paste operations.

The operator should not be required to edit implementation
source manually.

After a successful execution result, continue to the next
defined development step without redundant confirmation.

Do not rerun completed development steps unless a regression,
unresolved defect, or checkpoint inconsistency requires it.

Do not use broad staging commands, destructive repository
cleanup, force pushes, or uncontrolled source replacement.

Do not create Desktop output unless explicitly requested.

### 10. Resume instructions

At documentation generation time:

- B-4-INTERIM-SAVE-1: COMPLETE.
- B-4-INTERIM-SAVE-2-A: COMPLETE.
- B-4-INTERIM-SAVE-2-B: documentation update in progress.
- B-4-INTERIM-SAVE-3: pending save-preparation verification.
- B-4-INTERIM-SAVE-4: pending commit and remote publication.

After successful publication, verify the new saved HEAD
and resume from a remaining B-4 development gap review.

Do not assume that the remaining B-4 work is complete.
Do not restart the completed B-3 implementation.
Do not advance to B-5 merely because the intermediate
checkpoint has been saved.

The next implementation target must be selected from the
actual remaining coverage gaps and existing source inventory.

### 11. Pending source inventory and interface reference

The following entries are mechanically extracted from the local source files.
They are interface navigation aids, not a substitute for the implementation.

#### src/gen4_berry_consumption.js

- SHA256: F40DEFB1DDF4E472E4E365FA8A5749C30F4E57DBDE8D3782EAB0066FA888B462
- Source lines: 606

Dependencies:
- ./gen4_berry_effect
- ./gen4_berry_eligibility
- ./gen4_berry_stat_effect
- ./gen4_berry_status_effect
- ./gen4_confusion_lifecycle
- pokemon-showdown

Declared functions:
- consumedState
- evaluateBerryConsumption
- evaluated
- exactKeys
- held
- id
- isObject
- makeOutcome
- result
- unchanged
- validState

Export declaration context:

~~~javascript
module.exports = {
    SUPPORTED,
    evaluateBerryConsumption
};
~~~

Diagnostic authorization anchors:

~~~text
91: diagnosticOnly: true,
95: executionAuthorized: false,
96: formalEvidenceAuthorized: false,
97: productionSelectionAuthorized: false,
101: turnOutcomeCalculated: false,
102: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
106: function held(reason, extra = {}) {
202: return held("invalid_input");
206: return held("invalid_or_incomplete_state");
211: return held("unsupported_boundary");
223: return held("unknown_external_interaction");
231: return held("unsupported_confusion_resolution");
280: return held("invalid_generated_transition");
308: return held("unknown_or_unsupported_item", {
318: return held("unsupported_berry_trigger", {
341: return held("eligibility_held", {
390: return held("effect_held", {
439: return held("confusion_lifecycle_held", {
495: return held(
~~~

#### src/gen4_berry_effect.js

- SHA256: 00A851D10AAFEA819468EC4D135C21AFC0C4B8872482930F9AC04A8D075F594A
- Source lines: 215

Dependencies:
- ./gen4_berry_eligibility
- pokemon-showdown

Declared functions:
- calculateRecoveryBerryEffect
- held
- id
- isObject
- result
- validBaseHP

Export declaration context:

~~~javascript
module.exports = {
    FLAVOR_MINUS_STATS,
    calculateRecoveryBerryEffect
};
~~~

Diagnostic authorization anchors:

~~~text
61: diagnosticOnly: true,
66: probabilityCalculated: false,
67: executionAuthorized: false,
68: formalEvidenceAuthorized: false,
69: productionSelectionAuthorized: false,
70: turnOutcomeCalculated: false,
71: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
75: function held(reason, extra = {}) {
87: return held("invalid_input");
98: return held("unsupported_input_field");
122: return held("eligibility_held", context);
126: return held("unsupported_recovery_berry", context);
143: return held(
144: "unknown_external_consumption_state",
161: return held("invalid_base_max_hp", context);
183: return held("unknown_nature", context);
189: return held("unknown_nature", context);
~~~

#### src/gen4_berry_eligibility.js

- SHA256: 001CDB86D804FB4804BF3D631E0CF7E443F434B417DB140CCB1BEDB59F304EF5
- Source lines: 403

Dependencies:
- pokemon-showdown

Declared functions:
- evaluateBerryEligibility
- evaluated
- held
- id
- isObject
- knownAbility
- result
- validHP

Export declaration context:

~~~javascript
module.exports = {
    RECOVERY_BERRIES,
    STATUS_BERRIES,
    STAT_BERRIES,
    SUPPORTED_BERRIES,
    SPECIAL_TRIGGER_BERRIES,
    evaluateBerryEligibility
};
~~~

Diagnostic authorization anchors:

~~~text
83: diagnosticOnly: true,
87: probabilityCalculated: false,
88: executionAuthorized: false,
89: formalEvidenceAuthorized: false,
90: productionSelectionAuthorized: false
~~~

Hold and unsupported-state anchors:

~~~text
94: function held(reason, extra = {}) {
130: return held("invalid_input");
150: return held("unsupported_input_field");
165: return held("invalid_hp");
169: return held("unknown_trigger_boundary");
175: return held("unknown_item");
193: return held("invalid_item", context);
202: return held(
203: "unknown_or_non_gen4_item",
217: return held(
239: return held(
240: "unknown_or_non_gen4_ability",
250: return held(
251: "unknown_suppression_state",
297: return held(
298: "unknown_status",
307: return held(
308: "unknown_confusion_state",
357: return held(
358: "unknown_gluttony_activation_state",
~~~

#### src/gen4_berry_stat_effect.js

- SHA256: 73F3710F1D2D33113B6FBF9266BC55470D7D42FA56A5A73B0CE85D76006430AF
- Source lines: 329

Dependencies:
- ./gen4_berry_eligibility

Declared functions:
- calculateStatBerryEffect
- evaluated
- held
- id
- isObject
- outcome
- result
- validBoosts

Export declaration context:

~~~javascript
module.exports = {
    STATS,
    calculateStatBerryEffect
};
~~~

Diagnostic authorization anchors:

~~~text
54: diagnosticOnly: true,
56: probabilityCalculated: status === "evaluated",
64: executionAuthorized: false,
65: formalEvidenceAuthorized: false,
66: productionSelectionAuthorized: false,
67: turnOutcomeCalculated: false,
68: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
72: function held(reason, extra = {}) {
89: return held("invalid_input");
103: return held("unsupported_input_field");
113: return held("unsupported_stat_berry", {
119: return held("unknown_or_invalid_boosts", {
125: return held("unknown_focus_energy", {
148: return held("eligibility_held", context);
203: return held(
230: return held(
231: "unknown_external_consumption_state",
250: return held(
302: return held(
~~~

#### src/gen4_berry_status_effect.js

- SHA256: 3AF0EC4DC73ED6A3DE901A3A0D338E1A3C4FD82563CA6081307D27D25203D797
- Source lines: 219

Dependencies:
- ./gen4_berry_eligibility

Declared functions:
- calculateStatusBerryEffect
- held
- id
- isObject
- noEffect
- result

Export declaration context:

~~~javascript
module.exports = {
    calculateStatusBerryEffect
};
~~~

Diagnostic authorization anchors:

~~~text
55: diagnosticOnly: true,
61: probabilityCalculated: false,
62: executionAuthorized: false,
63: formalEvidenceAuthorized: false,
64: productionSelectionAuthorized: false,
65: turnOutcomeCalculated: false,
66: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
70: function held(reason, extra = {}) {
89: return held("invalid_input");
100: return held("unsupported_input_field");
106: return held("unsupported_status_berry", {
115: return held("unknown_major_status", {
121: return held("unknown_confusion_state", {
146: return held("eligibility_held", context);
157: return held(
158: "unknown_external_consumption_state",
186: return held(
~~~

#### src/gen4_berry_update_boundary.js

- SHA256: 1B3CC4AD8E2D5BF261CEA1673F3EE41008BA36309CB76B4C44AB47344EB8E5E7
- Source lines: 432

Dependencies:
- ./gen4_berry_consumption

Declared functions:
- classify
- evaluateBerryUpdateBoundary
- exactKeys
- flags
- getOrders
- held
- validBench
- validHP
- validSpeed

Export declaration context:

~~~javascript
module.exports = {
    PHASES,
    evaluateBerryUpdateBoundary
};
~~~

Diagnostic authorization anchors:

~~~text
27: diagnosticOnly: true,
29: executionAuthorized: false,
30: formalEvidenceAuthorized: false,
31: productionSelectionAuthorized: false,
33: residualCalculated: false,
34: turnOutcomeCalculated: false,
35: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
39: function held(reason, detail = null) {
158: return held("invalid_input");
165: return held("update_boundary_unconfirmed");
173: return held("invalid_state");
180: return held("invalid_bench");
187: return held("invalid_controls");
197: return held("invalid_side_control", side);
206: return held("unresolved_side_control", side);
215: return held("invalid_branch_budget");
227: return held("remaining_party_unresolved");
235: return held("effective_speed_unresolved");
239: return held("branch_budget_exceeded");
273: return held(
289: return held(
305: return held(
322: return held(
334: return held("branch_budget_exceeded");
407: return held("probability_not_conserved");
~~~

#### src/gen4_binding_lifecycle.js

- SHA256: B743AD8A9846F92785F1814B1A722F46061C052316B6F68B814AB6A887401BEC
- Source lines: 304

Dependencies:
- ./gen4_residual_binding_event

Declared functions:
- clearBinding
- held
- identity
- object
- opposite
- readBinding
- reconcileBindingAfterSwitch
- validMember
- validState

Export declaration context:

~~~javascript
module.exports = {
    reconcileBindingAfterSwitch
};
~~~

Diagnostic authorization anchors:

~~~text
49: diagnosticOnly: true,
50: executionAuthorized: false,
51: formalEvidenceAuthorized: false,
52: productionSelectionAuthorized: false
293: residualCalculated: false,
294: diagnosticOnly: true,
295: executionAuthorized: false,
296: formalEvidenceAuthorized: false,
297: productionSelectionAuthorized: false
~~~

Hold and unsupported-state anchors:

~~~text
44: function held(reason) {
151: return held("binding_lifecycle_invalid_input");
155: return held("binding_lifecycle_switch_unconfirmed");
162: return held("binding_lifecycle_switch_kind_unsupported");
166: return held("binding_lifecycle_transfer_unknown");
182: return held("binding_lifecycle_identity_mismatch");
190: return held("binding_lifecycle_entry_unresolved");
197: return held("binding_lifecycle_replacement_unconfirmed");
207: return held("binding_lifecycle_outgoing_invalid");
221: return held("binding_lifecycle_state_unknown");
227: return held("binding_lifecycle_incoming_binding_unresolved");
248: return held("binding_lifecycle_source_unresolved");
260: return held("binding_lifecycle_transition_unresolved");
~~~

#### src/gen4_binding_state.js

- SHA256: 6A8E40D434C59632BD1E104CAC5DE45EB08B43C7EEDC64B8E859BF6CD33542B3
- Source lines: 509

Dependencies:
- ./gen4_residual_binding_event
- pokemon-showdown

Declared functions:
- evaluateBindingSwitchRestriction
- evaluated
- getBindingDurationDistribution
- held
- id
- initializeBinding
- object
- opposite
- readAbility
- readBinding
- readEffectiveItem
- readFlag
- result
- validHP
- validIdentity
- validState

Export declaration context:

~~~javascript
module.exports = {
    getBindingDurationDistribution,
    initializeBinding,
    evaluateBindingSwitchRestriction
};
~~~

Diagnostic authorization anchors:

~~~text
56: diagnosticOnly: true,
57: executionAuthorized: false
70: diagnosticOnly: true,
71: executionAuthorized: false,
72: productionSelectionAuthorized: false
441: diagnosticOnly: true,
442: executionAuthorized: false,
443: productionSelectionAuthorized: false
~~~

Hold and unsupported-state anchors:

~~~text
51: function held(reason) {
269: return held("binding_source_invalid");
275: return held("binding_source_item_unknown");
305: return held("binding_initialization_invalid");
309: return held("binding_application_unconfirmed");
325: return held("binding_participant_fainted");
336: return held("binding_participant_identity_unknown");
342: return held("binding_target_state_unknown");
361: return held(
419: return held("binding_switch_input_invalid");
426: return held("binding_switch_target_fainted");
432: return held("binding_switch_state_unknown");
466: return held("binding_switch_context_unknown");
482: return held("binding_switch_source_unknown");
488: return held("binding_switch_item_unknown");
~~~

#### src/gen4_confusion_lifecycle.js

- SHA256: 3F21F4F2A54AF4BCD394EC2C0FE4E6E59DA205014305A5EEF8BD802FCE71AC28
- Source lines: 407

Dependencies:
- pokemon-showdown

Declared functions:
- branch
- clearConfusion
- evaluateConfusionApplication
- evaluateConfusionBeforeMove
- evaluateConfusionSwitchOut
- evaluateConfusionUpdate
- evaluated
- exactKeys
- hasOwnTempo
- held
- isObject
- removed
- result
- unchanged
- validState

Export declaration context:

~~~javascript
module.exports = {
    INITIAL_COUNTERS,
    evaluateConfusionApplication,
    evaluateConfusionBeforeMove,
    evaluateConfusionUpdate,
    evaluateConfusionSwitchOut
};
~~~

Diagnostic authorization anchors:

~~~text
110: diagnosticOnly: true,
118: executionAuthorized: false,
119: formalEvidenceAuthorized: false,
120: productionSelectionAuthorized: false,
121: turnOutcomeCalculated: false,
122: battleResultCalculated: false
~~~

Hold and unsupported-state anchors:

~~~text
126: function held(reason) {
147: return held("invalid_generated_transition");
184: return held("invalid_input");
190: return held("invalid_state");
200: return held("unknown_application_context");
267: return held("invalid_input");
273: return held("invalid_state");
277: return held("confusion_boundary_unconfirmed");
293: return held("own_tempo_update_unresolved");
335: return held("invalid_input");
341: return held("invalid_state");
345: return held("update_boundary_unconfirmed");
374: return held("invalid_input");
380: return held("invalid_state");
387: return held("switch_context_unresolved");
~~~

#### src/gen4_residual_binding_event.js

- SHA256: E0077F5DC4CA575BEEE2D9183471FCD66BCEB402A91744F5D11BEAC27ECE6A88
- Source lines: 370

Dependencies:
- pokemon-showdown

Declared functions:
- clearBinding
- clone
- createBindingResidualEvents
- effectiveAbility
- evaluated
- held
- id
- object
- opposite
- readBinding
- resolveBindingResidualEvent
- setHP
- validEvent
- validHP
- validIdentity

Export declaration context:

~~~javascript
module.exports = {
    BINDING_MOVES,
    createBindingResidualEvents,
    resolveBindingResidualEvent
};
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
44: function held(reason) {
214: return held("invalid_binding_event_input");
233: return held("binding_state_unknown");
250: return held("binding_duration_unknown");
258: return held("binding_context_unsupported");
275: return held("binding_source_identity_unknown");
301: return held("binding_source_activity_unknown");
316: return held("binding_target_ability_unknown");
337: return held("binding_base_max_hp_unknown");
~~~

#### src/gen4_residual_effective_ability.js

- SHA256: 9F8505FA2B727741042654F500C81D9F880A491B5C70D8A2E3918A7105074917
- Source lines: 112

Dependencies:
- ./gen4_effect_suppression
- pokemon-showdown

Declared functions:
- id
- readFlag
- resolveResidualEffectiveAbility

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    resolveResidualEffectiveAbility
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
~~~

#### src/gen4_residual_embargo_event.js

- SHA256: D027FD64D511999EEA10FB47E48DA9AA0194308FD876C843BF8851F7A5DE4F09
- Source lines: 260

Dependencies:
- No literal require dependency found.

Declared functions:
- createEmbargoResidualEvents
- held
- isRecord
- readEmbargo
- resolved
- resolveEmbargoResidualEvent

Export declaration context:

~~~javascript
module.exports = {
    INITIAL_DURATION,
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
};
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
13: function held(reason) {
170: return held("invalid_embargo_input");
182: return held("invalid_embargo_event");
197: return held("invalid_pokemon_state:" + side);
206: return held("uncloneable_embargo_state");
221: return held(current.reason);
~~~

#### src/gen4_residual_handler_order.js

- SHA256: 7ECB185563C73669D11C07E37524288F57A47604EE763E7506AE8C3AA2F773B1
- Source lines: 293

Dependencies:
- No literal require dependency found.

Declared functions:
- compareResidualHandlers
- evaluateResidualHandlerOrder
- exactKeys
- factorialWithinLimit
- flags
- held
- permutations
- record
- validInteger

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    compareResidualHandlers,
    evaluateResidualHandlerOrder
});
~~~

Diagnostic authorization anchors:

~~~text
19: diagnosticOnly:true,
23: residualCalculated:false,
26: executionAuthorized:false,
27: formalEvidenceAuthorized:false,
28: productionSelectionAuthorized:false,
29: turnOutcomeCalculated:false,
30: battleResultCalculated:false
~~~

Hold and unsupported-state anchors:

~~~text
34: function held(reason) {
98: return held("invalid_input");
105: return held("order_evidence_unconfirmed");
115: return held("invalid_speed_evidence");
119: return held("invalid_branch_budget");
126: return held("invalid_events");
136: return held("invalid_handler_metadata");
144: return held("invalid_event");
152: return held("invalid_event_id");
163: return held("invalid_handler_priority");
170: return held("invalid_event_mode");
177: return held("invalid_event_side");
184: return held("invalid_atomic_side");
229: return held("branch_budget_exceeded");
~~~

#### src/gen4_residual_item_event.js

- SHA256: 0AE3B8E625A618FDA53382C8EBDD8723A11AF12A630F52F348506D147E564A64
- Source lines: 321

Dependencies:
- ./end_turn_v06
- ./gen4_berry_eligibility
- ./gen4_residual_effective_ability
- pokemon-showdown

Declared functions:
- createHeldItemResidualEvents
- effectiveAbility
- effectiveTypes
- held
- id
- resolved
- resolveHeldItemResidualEvent

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
47: function held(reason) {
137: return held("unsupported_held_item_event");
166: return held("held_item_state_conflict");
175: return held("held_item_unknown");
190: return held(
198: return held("effective_ability_unknown");
204: return held("effective_types_unknown");
219: return held("item_suppression_unknown");
248: return held(
~~~

#### src/gen4_residual_orb_event.js

- SHA256: B4B4E8A26BD9CC612C200449FDFFCEC9A1A0816B3013DD17A34D248D3E4B0E7D
- Source lines: 423

Dependencies:
- ./end_turn_v06
- ./gen4_berry_eligibility
- ./gen4_residual_effective_ability
- pokemon-showdown

Declared functions:
- createOrbResidualEvents
- effectiveAbility
- effectiveTypes
- effectiveWeather
- held
- id
- resolved
- resolveOrbResidualEvent

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    createOrbResidualEvents,
    resolveOrbResidualEvent
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
46: function held(reason) {
201: return held("unsupported_orb_event");
230: return held("held_item_state_conflict");
239: return held("held_item_unknown");
251: return held(
259: return held("effective_ability_unknown");
273: return held("item_suppression_unknown");
286: return held("status_unknown");
293: return held("status_unknown");
301: return held("status_state_conflict");
312: return held("unsupported_status");
324: return held("effective_types_unknown");
330: return held("effective_weather_unknown");
340: return held(
~~~

#### src/gen4_residual_ordered_schedule.js

- SHA256: B3A9575B0E66E8CD82EE0425F58F34B737C91A236E0DB8297D16C071879B3A89
- Source lines: 277

Dependencies:
- ./gen4_residual_handler_order

Declared functions:
- evaluateOrderedResidualSchedule
- exactKeys
- held

Export declaration context:

~~~javascript
module.exports=Object.freeze({
    evaluateOrderedResidualSchedule
});
~~~

Diagnostic authorization anchors:

~~~text
8: diagnosticOnly:true,
9: executionAuthorized:false,
10: formalEvidenceAuthorized:false,
11: productionSelectionAuthorized:false,
12: residualCalculated:false,
13: turnOutcomeCalculated:false,
14: battleResultCalculated:false
~~~

Hold and unsupported-state anchors:

~~~text
17: function held(reason,detail=null) {
46: return held("invalid_input");
53: return held("resolver_unavailable");
61: return held("invalid_order_evidence");
71: return held("invalid_branch_budget");
82: return held(
94: return held("invalid_order_probability");
110: return held("invalid_order_branch_count");
120: return held("branch_budget_exceeded");
141: return held("invalid_order_branch");
161: return held("event_identity_conflict");
170: return held("branch_budget_exceeded");
184: return held(
196: return held("invalid_schedule_branch_count");
202: return held("branch_budget_exceeded");
213: return held("branch_probability_invalid");
224: return held("branch_budget_exceeded");
237: return held("probability_mass_invalid");
~~~

#### src/gen4_residual_recovery_event.js

- SHA256: A9C000283D604CB87698AC13CE78A41304CC1AD5F0DA0EE8245D5BF8E83981F1
- Source lines: 471

Dependencies:
- pokemon-showdown

Declared functions:
- baseAmount
- createRecoveryResidualEvents
- effectiveAbility
- effectiveItem
- held
- id
- opposite
- readEffect
- readFlag
- readSeedRecipient
- resolved
- resolveLeechSeed
- resolveRecoveryResidualEvent
- resolveSelfRecovery
- rootAmount
- setHP
- validateHP
- validateOrder

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
37: function held(reason) {
310: return held("recovery_item_or_ability_unknown:" + side);
329: return held("leech_seed_source_slot_unknown");
345: return held("leech_seed_effective_ability_unknown");
359: return held("leech_seed_item_interaction_pending");
365: return held("leech_seed_heal_block_unknown");
420: return held("unsupported_recovery_event");
429: return held("unsupported_recovery_event");
447: return held("recovery_effect_state_unknown");
~~~

#### src/gen4_residual_scheduler.js

- SHA256: FD0D2BAB530603BBDDBEE964424DEF9E9F5F972486F26B68F7928996CF0C18E3
- Source lines: 531

Dependencies:
- ./gen4_residual_ordered_schedule

Declared functions:
- classify
- evaluateHandlerOrderedResidualSchedule
- evaluateResidualSchedule
- evaluateScheduleInternal
- exactKeys
- expectedHP
- flags
- held
- probabilityOf
- validateBench
- validatePokemon
- validateResolution
- validateSchedule
- validateState

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    evaluateResidualSchedule,
    evaluateHandlerOrderedResidualSchedule
});
~~~

Diagnostic authorization anchors:

~~~text
76: diagnosticOnly:true,
77: executionAuthorized:false,
78: formalEvidenceAuthorized:false,
79: productionSelectionAuthorized:false,
80: turnOutcomeCalculated:false,
81: battleResultCalculated:false
502: residualCalculated:false,
~~~

Hold and unsupported-state anchors:

~~~text
85: function held(reason) {
326: return held("initial_party_count_unknown");
369: return held(
378: return held("branch_budget_exceeded");
391: return held(
404: return held(
437: return held("branch_budget_exceeded");
~~~

#### src/gen4_residual_status_event.js

- SHA256: 99A1F917404F62F2B52EF663889386F98D777977D91CCF5FCCB7EB7589AEC63D
- Source lines: 233

Dependencies:
- ./status_residual

Declared functions:
- createStatusResidualEvents
- held
- id
- resolved
- resolveStatusResidualEvent

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    createStatusResidualEvents,
    resolveStatusResidualEvent
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
25: function held(reason) {
81: return held("unsupported_status_event");
116: return held("unsupported_status:" + status);
133: return held("effective_ability_unknown");
144: return held("ability_state_conflict");
152: return held("ability_suppression_unresolved");
159: return held("toxic_counter_unknown");
~~~

#### src/gen4_residual_update_integration.js

- SHA256: 5279BD1E08912932E239B840798DFC326364A9825BEFA4DDE1BBFF64DB0E2072
- Source lines: 639

Dependencies:
- ./gen4_berry_update_boundary
- ./gen4_residual_binding_event
- ./gen4_residual_embargo_event
- ./gen4_residual_item_event
- ./gen4_residual_orb_event
- ./gen4_residual_recovery_event
- ./gen4_residual_scheduler
- ./gen4_residual_status_event
- ./gen4_residual_update_projection
- ./gen4_residual_weather_event

Declared functions:
- charge
- classify
- createSchedule
- evaluateResidualUpdateIntegration
- exactKeys
- held
- record
- runResidual
- runUpdate
- speedEvidenceChanged
- validBench

Export declaration context:

~~~javascript
module.exports = {
    evaluateResidualUpdateIntegration
};
~~~

Diagnostic authorization anchors:

~~~text
54: diagnosticOnly:true,
56: executionAuthorized:false,
57: formalEvidenceAuthorized:false,
58: productionSelectionAuthorized:false,
61: residualCalculated:false,
62: turnOutcomeCalculated:false,
63: battleResultCalculated:false
~~~

Hold and unsupported-state anchors:

~~~text
78: function held(reason,detail = null) {
186: return held("unknown_residual_event");
231: return held("invalid_input");
238: return held("integration_scope_unconfirmed");
247: return held("invalid_state");
254: return held("invalid_bench");
264: return held("residual_order_unresolved");
277: return held("invalid_phase_controls");
285: return held("invalid_branch_budget");
296: return held(
306: return held("remaining_party_unresolved");
345: return held(
358: return held("branch_budget_exceeded");
373: return held(
380: return held("branch_budget_exceeded");
397: return held(
415: return held(
449: return held("branch_budget_exceeded");
463: return held(
470: return held("branch_budget_exceeded");
485: return held(
537: return held(
557: return held(
579: return held("probability_mass_invalid");
~~~

#### src/gen4_residual_update_projection.js

- SHA256: 29CEA955EA78022EE30C056F533A4C15296AA17586C3A319E5946323443E8F85
- Source lines: 467

Dependencies:
- node:util

Declared functions:
- applyBerryState
- evaluated
- exactKeys
- held
- id
- own
- projectBerryState
- record
- same
- validateState
- volatileActivity

Export declaration context:

~~~javascript
module.exports = {
    STATE_KEYS,
    projectBerryState,
    applyBerryState
};
~~~

Diagnostic authorization anchors:

~~~text
43: diagnosticOnly:true,
45: executionAuthorized:false,
46: formalEvidenceAuthorized:false,
47: productionSelectionAuthorized:false,
49: turnOutcomeCalculated:false,
50: battleResultCalculated:false
~~~

Hold and unsupported-state anchors:

~~~text
87: function held(reason,detail = null) {
209: return held("invalid_pokemon");
216: return held("invalid_config");
223: return held("invalid_volatiles");
230: return held(
240: return held("invalid_projected_state");
255: return held(
267: return held("fainted_state_conflict");
274: return held("ability_suppression_conflict");
294: return held(
301: return held(
321: return held("embargo_duration_unresolved");
331: return held("confusion_counter_conflict");
345: return held("invalid_updated_state");
355: return held(
369: return held("invalid_hp_transition");
379: return held("invalid_item_transition");
386: return held("invalid_status_transition");
453: return held(
~~~

#### src/gen4_residual_weather_event.js

- SHA256: BC697AF6497B9E5FCA74A08AD3173ED7EAAAF01B84CB4DFF8F0D4062A74DB2EE
- Source lines: 413

Dependencies:
- ./end_turn_v06
- ./gen4_berry_eligibility
- pokemon-showdown

Declared functions:
- clearStatus
- createWeatherResidualEvent
- effectiveAbility
- effectiveTypes
- held
- id
- resolved
- resolveWeatherResidualEvent
- synchronizeHP
- validateHP
- weatherOnly

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
});
~~~

Diagnostic authorization anchors:

~~~text
~~~

Hold and unsupported-state anchors:

~~~text
42: function held(reason) {
244: return held("unsupported_weather_event");
263: return held("weather_unknown");
269: return held("unsupported_weather");
283: return held("weather_expiration_pending");
290: return held("weather_suppression_unknown");
308: return held(
333: return held(
351: return held(
374: return held(
~~~

#### src/gen4_self_faint_terminal.js

- SHA256: 076842628DD75B9026A176A9E71A3EF4D48FBAFAC23E440121EB17940DA3F0B5
- Source lines: 378

Dependencies:
- ./attack_residual_resolution

Declared functions:
- evaluateExchangeTerminal
- held
- holdExchange
- resolveTerminalAfterExchange
- validateBench
- validateHP
- validateKeys

Export declaration context:

~~~javascript
module.exports = Object.freeze({
    RULES,
    resolveTerminalAfterExchange,
    evaluateExchangeTerminal
});
~~~

Diagnostic authorization anchors:

~~~text
13: diagnosticOnly:true,
14: executionAuthorized:false,
15: formalEvidenceAuthorized:false,
16: productionSelectionAuthorized:false,
17: turnOutcomeCalculated:false,
18: residualCalculated:false,
78: battleResultCalculated:false,
213: battleResultCalculated:
270: exchange.diagnosticOnly !== true ||
271: exchange.executionAuthorized !== false ||
272: exchange.productionSelectionAuthorized !== false ||
273: exchange.formalEvidenceAuthorized !== false
364: battleResultCalculated:
~~~

Hold and unsupported-state anchors:

~~~text
64: function held(reason, rule) {
111: return held(
129: ...held(
172: return held(
252: ...held(reason,rule),
~~~

### 12. Persistent test inventory

All 41 pending test suites passed the interim verification.
The anchors below describe test declarations and acceptance conditions.
They are not newly executed test results.

#### tests/gen4_berry_confusion_integration_reference_test.js

- SHA256: 941C8F1784CF884FA360CD536F1059BA99B4C524E8A91AFF24ECAA939052E76D
- Source lines: 674
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
124: assert.equal(result.diagnosticOnly, true);
125: assert.equal(result.executionAuthorized, false);
126: assert.equal(result.formalEvidenceAuthorized, false);
127: assert.equal(result.productionSelectionAuthorized, false);
128: assert.equal(result.liveStateMutationApplied, false);
129: assert.equal(result.naturalTriggerTimingCalculated, false);
163: assert.equal(branch.itemConsumed, consumed);
227: assert.equal(
236: assert.equal(
243: assert.equal(
254: assert.equal(
265: assert.equal(
279: assert.equal(
328: assert.equal(
340: assert.equal(after.confused, true);
359: assert.equal(
366: assert.equal(
371: assert.equal(
378: assert.equal(legacy.status, "held");
380: assert.equal(
398: assert.equal(after.confused, false);
412: assert.equal(
417: assert.equal(
422: assert.equal(
440: const scenarios = [];
548: assert.equal(scenarios.length, 95);
633: assert.equal(accepted, true);
634: assert.equal(totals.battles, 760);
635: assert.equal(totals.comparisons, 760);
636: assert.equal(totals.matched, 760);
637: assert.equal(totals.mismatched, 0);
638: assert.equal(totals.errors, 0);
639: assert.equal(totals.unexpectedHeld, 0);
640: assert.equal(totals.legacyHoldsResolved, 40);
641: assert.equal(totals.newConfusionChecks, 320);
642: assert.equal(totals.existingConfusionChecks, 200);
643: assert.equal(totals.preventionChecks, 40);
644: assert.equal(totals.consumed, 600);
645: assert.equal(totals.notConsumed, 160);
646: assert.equal(totals.probabilityBranches, 1720);
647: assert.equal(totals.repeatChecks, 760);
648: assert.equal(totals.compatibilityChecks, 400);
649: assert.equal(failures.size, 0);
663: assert.equal(Object.keys(categories).length, 9);
~~~

#### tests/gen4_berry_confusion_integration_test.js

- SHA256: 819B8294B6635D8629E7E5285E6F726C585498030B555E4897D9FF710F43D215
- Source lines: 443
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- node:assert/strict

Coverage and acceptance anchors:

~~~text
69: assert.equal(output.diagnosticOnly, true);
80: assert.equal(output[key], false);
95: assert.equal(output.outcomes.length, 0);
112: assert.equal(output.status, "evaluated");
113: assert.equal(output.outcomes.length, 4);
123: assert.equal(branch.probability, 0.25);
124: assert.equal(branch.state.confused, true);
125: assert.equal(branch.confusionApplied, true);
126: assert.equal(branch.confusionChanged, true);
127: assert.equal(branch.confusionBlocked, false);
128: assert.equal(branch.state.item, "");
129: assert.equal(branch.itemConsumed, true);
140: assert.equal(branch.consumedItem, item);
141: assert.equal(branch.state.currentHP, 49);
142: assert.equal(branch.hpChange, 19);
143: assert.equal(branch.actualHealing, 19);
144: assert.equal(branch.requestedHealing, 19);
145: assert.equal(branch.confusionRequested, true);
151: assert.equal(repeated.status, "evaluated");
152: assert.equal(repeated.outcomes.length, 1);
153: assert.equal(
178: assert.equal(output.status, "evaluated");
179: assert.equal(output.outcomes.length, 1);
188: assert.equal(branch.state.currentHP, 49);
189: assert.equal(branch.itemConsumed, true);
190: assert.equal(branch.confusionAlreadyActive, true);
191: assert.equal(branch.confusionChanged, false);
204: assert.equal(output.status, "evaluated");
205: assert.equal(output.outcomes.length, 1);
209: assert.equal(branch.state.confused, false);
210: assert.equal(branch.state.confusionState, null);
211: assert.equal(branch.state.currentHP, 49);
212: assert.equal(branch.itemConsumed, true);
213: assert.equal(branch.confusionBlocked, true);
240: assert.equal(output.status, "evaluated");
241: assert.equal(output.outcomes.length, 1);
242: assert.equal(output.outcomes[0].itemConsumed, false);
257: assert.equal(output.status, "evaluated");
258: assert.equal(output.outcomes.length, 1);
259: assert.equal(output.outcomes[0].itemConsumed, false);
267: assert.equal(output.status, "evaluated");
268: assert.equal(output.outcomes.length, 1);
269: assert.equal(output.outcomes[0].state.confused, false);
270: assert.equal(output.outcomes[0].state.currentHP, 49);
271: assert.equal(output.outcomes[0].itemConsumed, true);
286: assert.equal(output.status, "evaluated");
287: assert.equal(output.outcomes.length, 1);
289: assert.equal(output.outcomes[0].itemConsumed, false);
299: assert.equal(output.status, "evaluated");
300: assert.equal(output.outcomes[0].itemConsumed, false);
311: assert.equal(output.status, "held");
312: assert.equal(
328: assert.equal(output.status, "evaluated");
329: assert.equal(output.outcomes.length, 1);
330: assert.equal(output.outcomes[0].state.confused, false);
331: assert.equal(output.outcomes[0].itemConsumed, true);
332: assert.equal(output.outcomes[0].confusionBlocked, true);
343: assert.equal(output.status, "held");
381: assert.equal(
386: assert.equal(output.outcomes[1].state.boosts.atk, 0);
403: assert.equal(branch.state.status, "tox");
404: assert.equal(branch.state.toxicCounter, 4);
405: assert.equal(branch.state.focusEnergy, true);
406: assert.equal(branch.state.boosts.atk, 2);
410: check("deterministic transitions", () => {
426: assert.equal(core, 16);
427: assert.equal(flavorChecks, 5);
428: assert.equal(branchChecks, 20);
429: assert.equal(repeatChecks, 20);
430: assert.equal(existingChecks, 25);
431: assert.equal(suppressionChecks, 25);
432: assert.equal(compatibilityChecks, 19);
441: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_consumption_reference_test.js

- SHA256: 8B743FB176A5F97B550F788B783172A0455A0D332D627A95F7BF5E8C23CB597C
- Source lines: 834
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
119: const scenarios = [];
312: assert.equal(
321: assert.equal(
328: assert.equal(
431: assert.equal(
447: assert.equal(prediction[key], false);
633: const trials = 8;
791: assert.equal(accepted, true);
792: assert.equal(scenarios.length, 424);
793: assert.equal(trials, 8);
794: assert.equal(totals.comparisons, 3392);
795: assert.equal(totals.matched, 3352);
796: assert.equal(totals.mismatched, 0);
797: assert.equal(totals.errors, 0);
798: assert.equal(totals.expectedHeld, 40);
799: assert.equal(totals.unexpectedHeld, 0);
800: assert.equal(totals.consumed, 1992);
801: assert.equal(totals.notConsumed, 1400);
802: assert.equal(totals.branches, 4224);
803: assert.equal(totals.repeatChecks, 2824);
804: assert.equal(failureGroups.size, 0);
822: assert.equal(Object.keys(categories).length, 13);
~~~

#### tests/gen4_berry_consumption_test.js

- SHA256: 13B909F6D7F129FE927A0AB708113F51D82F86944331479BB1386738D7F3C614
- Source lines: 653
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- node:assert/strict

Coverage and acceptance anchors:

~~~text
104: assert.equal(output.diagnosticOnly, true);
117: assert.equal(output[key], false);
129: assert.equal(
134: assert.equal(
140: assert.equal(branch.state.item, "");
141: assert.equal(
158: assert.equal(output.status, "evaluated");
161: assert.equal(branch.itemConsumed, true);
162: assert.equal(branch.state.item, "");
169: assert.equal(output.status, "evaluated");
170: assert.equal(output.outcomes.length, 1);
174: assert.equal(branch.itemConsumed, false);
179: assert.equal(SUPPORTED.length, 21);
180: assert.equal(new Set(SUPPORTED).size, 21);
205: assert.equal(supportedChecks, 21);
206: assert.equal(repeatChecks, 25);
221: assert.equal(
236: assert.equal(
252: assert.equal(
264: assert.equal(output.status, "held");
266: assert.equal(
271: assert.equal(output.outcomes.length, 0);
284: assert.equal(
289: assert.equal(
294: assert.equal(
328: assert.equal(state.status, "");
329: assert.equal(state.toxicCounter, 0);
330: assert.equal(state.sleepState, null);
331: assert.equal(state.confused, false);
332: assert.equal(state.confusionState, null);
349: assert.equal(state.status, "tox");
350: assert.equal(state.toxicCounter, 4);
351: assert.equal(state.confused, false);
352: assert.equal(state.confusionState, null);
368: assert.equal(state.status, "");
369: assert.equal(state.sleepState, null);
370: assert.equal(state.confused, true);
388: assert.equal(
424: assert.equal(
441: assert.equal(
446: assert.equal(
474: assert.equal(
480: assert.equal(
492: assert.equal(branch.actualBoost, 1);
494: assert.equal(branch.actualBoost, 0);
501: assert.equal(subsetChecks, 32);
531: assert.equal(suppressionChecks, 105);
572: assert.equal(
580: assert.equal(
604: assert.equal(
621: assert.equal(branch.state.boosts.atk, 0);
625: check("deterministic immutable transitions", () => {
651: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_effect_test.js

- SHA256: B360470A7C24AF4213AF7E3371DD00937B5D92DE973C8FDBE9722684E4AF2508
- Source lines: 373
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_effect
- ../src/gen4_berry_eligibility
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
55: assert.equal(result.diagnosticOnly, true);
56: assert.equal(result.effectApplied, false);
57: assert.equal(result.itemConsumed, false);
58: assert.equal(result.confusionApplied, false);
59: assert.equal(result.confusionResolved, false);
60: assert.equal(result.executionAuthorized, false);
61: assert.equal(result.formalEvidenceAuthorized, false);
62: assert.equal(result.productionSelectionAuthorized, false);
63: assert.equal(result.turnOutcomeCalculated, false);
64: assert.equal(result.battleResultCalculated, false);
72: assert.equal(result.status, "evaluated");
73: assert.equal(result.eligible, true);
74: assert.equal(result.requestedHealing, amount);
75: assert.equal(result.afterHP, afterHP);
76: assert.equal(
80: assert.equal(result.confusionRequested, confusion);
81: assert.equal(result.itemConsumptionRequired, true);
89: assert.equal(result.status, "evaluated");
90: assert.equal(result.requestedHealing, 0);
91: assert.equal(result.actualHealing, 0);
92: assert.equal(result.beforeHP, result.afterHP);
93: assert.equal(result.confusionRequested, false);
94: assert.equal(result.itemConsumptionRequired, false);
100: assert.equal(result.status, "held");
101: assert.equal(result.reason, reason);
102: assert.equal(result.itemConsumptionRequired, null);
292: assert.equal(natures.length, 25);
306: assert.equal(natureChecks, 125);
340: assert.equal(hpChecks, 4991);
343: check("deterministic immutable calculation", () => {
368: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_eligibility_reference_test.js

- SHA256: 563156C5CFADBA3F5A74FCAACCB429386C7E10E62FF40237C44EC45E68A6167A
- Source lines: 584
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_eligibility
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
14: const scenarios = [];
192: assert.equal(target.item, "");
255: assert.equal(
322: assert.equal(prediction.effectApplied, false);
323: assert.equal(prediction.itemConsumed, false);
324: assert.equal(prediction.executionAuthorized, false);
376: const trials = 4;
509: assert.equal(
514: assert.equal(
551: assert.equal(
557: assert.equal(totals.mismatched, 0);
558: assert.equal(totals.held, 0);
559: assert.equal(totals.errors, 0);
561: assert.equal(observedItems.size, 21);
567: assert.equal(
572: assert.equal(
577: assert.equal(
583: console.log("PERSISTENT_BERRY_ELIGIBILITY_REFERENCE: PASS");
~~~

#### tests/gen4_berry_eligibility_test.js

- SHA256: A94505EEF21DEEA85457A4F2C12E1520AA4C14B3EA7B6A53D2818E6809202C79
- Source lines: 465
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_eligibility
- node:assert/strict

Coverage and acceptance anchors:

~~~text
47: assert.equal(result.diagnosticOnly, true);
48: assert.equal(result.effectApplied, false);
49: assert.equal(result.itemConsumed, false);
50: assert.equal(result.probabilityCalculated, false);
51: assert.equal(result.executionAuthorized, false);
52: assert.equal(result.formalEvidenceAuthorized, false);
53: assert.equal(result.productionSelectionAuthorized, false);
61: assert.equal(result.status, "evaluated");
62: assert.equal(result.eligible, eligible);
63: assert.equal(result.eligibilityCalculated, true);
71: assert.equal(result.status, "held");
72: assert.equal(result.eligible, null);
73: assert.equal(result.eligibilityCalculated, false);
74: assert.equal(result.reason, reason);
78: assert.equal(SUPPORTED_BERRIES.length, 21);
79: assert.equal(new Set(SUPPORTED_BERRIES).size, 21);
80: assert.equal(RECOVERY_BERRIES.length, 7);
81: assert.equal(Object.keys(STATUS_BERRIES).length, 7);
82: assert.equal(Object.keys(STAT_BERRIES).length, 5);
368: assert.equal(result.category, "stat_boost");
369: assert.equal(result.targetStat, targetStat);
379: assert.equal(result.category, "critical_rate");
388: assert.equal(result.category, "random_stat_boost");
438: check("deterministic immutable evaluation", () => {
461: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_recovery_reference_test.js

- SHA256: DFBAB6ECED36948DB28D76E0DF2A07C64FA28899F917E6D4CEAAD24601621B6B
- Source lines: 620
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_effect
- ../src/gen4_berry_eligibility
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
21: const trials = 4;
22: const scenarios = [];
35: assert.equal(natures.length, 25);
36: assert.equal(RECOVERY_BERRIES.length, 7);
210: assert.equal(target.item, item);
250: assert.equal(target.item, "");
255: assert.equal(target.maxhp, expectedHP);
256: assert.equal(target.baseMaxhp, expectedHP);
373: assert.equal(prediction.diagnosticOnly, true);
374: assert.equal(prediction.itemConsumed, false);
375: assert.equal(prediction.confusionApplied, false);
376: assert.equal(prediction.executionAuthorized, false);
377: assert.equal(prediction.productionSelectionAuthorized, false);
580: assert.equal(scenarios.length, 420);
581: assert.equal(trials, 4);
582: assert.equal(observedItems.size, 7);
583: assert.equal(observedNatures.size, 25);
585: assert.equal(totals.comparisons, 1680);
586: assert.equal(totals.matched, 1680);
587: assert.equal(totals.mismatched, 0);
588: assert.equal(totals.held, 0);
589: assert.equal(totals.errors, 0);
591: assert.equal(totals.consumed, 1400);
592: assert.equal(totals.notConsumed, 280);
593: assert.equal(totals.oddHP, 840);
594: assert.equal(totals.evenHP, 840);
596: assert.equal(totals.confusionRequests, 280);
597: assert.equal(totals.confusionStarted, 200);
598: assert.equal(totals.confusionBlocked, 80);
600: assert.equal(failureGroups.size, 0);
602: assert.equal(
607: assert.equal(
612: assert.equal(
617: assert.equal(accepted, true);
619: console.log("PERSISTENT_RECOVERY_EFFECT_REFERENCE: PASS");
~~~

#### tests/gen4_berry_stat_effect_test.js

- SHA256: 2576DB826598A93F9EAAAFB8291DBC78867C9C3844D4F567657B75E7B5E7375B
- Source lines: 615
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_stat_effect
- node:assert/strict

Coverage and acceptance anchors:

~~~text
73: assert.equal(output.diagnosticOnly, true);
87: assert.equal(output[key], false, key);
106: assert.equal(
111: assert.equal(
131: assert.equal(output.status, "evaluated");
132: assert.equal(
137: assert.equal(output.outcomes.length, 1);
141: assert.equal(branch.effectChanged, false);
142: assert.equal(branch.actualBoost, 0);
166: assert.equal(
171: assert.equal(
176: assert.equal(output.outcomes.length, 1);
180: assert.equal(branch.selectedStat, stat);
181: assert.equal(branch.requestedBoost, 1);
183: assert.equal(
188: assert.equal(
195: assert.equal(
207: assert.equal(stageChecks, 130);
228: assert.equal(output.status, "evaluated");
229: assert.equal(
242: assert.equal(
255: assert.equal(
260: assert.equal(branch.actualBoost, 2);
263: assert.equal(
278: assert.equal(subsetChecks, 32);
279: assert.equal(candidateChecks, 80);
302: assert.equal(
307: assert.equal(
312: assert.equal(output.outcomes.length, 1);
316: assert.equal(
324: assert.equal(
329: assert.equal(
340: assert.equal(starfStageChecks, 130);
354: assert.equal(output.status, "evaluated");
355: assert.equal(
362: assert.equal(
367: assert.equal(
372: assert.equal(
377: assert.equal(
423: assert.equal(
428: assert.equal(
441: assert.equal(thresholdChecks, 21504);
470: assert.equal(output.status, "evaluated");
472: assert.equal(
487: assert.equal(output.status, "held");
488: assert.equal(output.outcomes.length, 0);
493: assert.equal(
511: assert.equal(
519: assert.equal(
528: assert.equal(
537: assert.equal(
546: assert.equal(
558: assert.equal(
573: assert.equal(branch.afterBoosts.atk, 0);
576: assert.equal(
582: check("deterministic immutable calculation", () => {
613: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_stat_reference_test.js

- SHA256: D635A41AF03C9C7BE13D0172B85F7E01ABA04229DD80FE6D5439D68689AD21DB
- Source lines: 892
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_stat_effect
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
35: const scenarios = [];
155: assert.equal(scenarios.length, 253);
232: assert.equal(target.maxhp, 154);
874: assert.equal(accepted, true);
875: assert.equal(aiAccepted, true);
876: assert.equal(totals.comparisons, 3264);
877: assert.equal(totals.matched, 3264);
878: assert.equal(totals.mismatched, 0);
879: assert.equal(totals.errors, 0);
880: assert.equal(aiTotals.comparisons, 3264);
881: assert.equal(aiTotals.matched, 3264);
882: assert.equal(aiTotals.mismatched, 0);
883: assert.equal(aiTotals.held, 0);
884: assert.equal(aiTotals.branches, 10240);
885: assert.equal(aiTotals.randomComparisons, 2344);
886: assert.equal(failureGroups.size, 0);
888: assert.equal(
~~~

#### tests/gen4_berry_status_effect_test.js

- SHA256: F4CE20B03C3BFF1BE2CDB97CB6298BD2FD02E8F775B7B302D092821A972D2A48
- Source lines: 413
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_status_effect
- node:assert/strict

Coverage and acceptance anchors:

~~~text
79: assert.equal(output[key], false, key);
82: assert.equal(output.diagnosticOnly, true);
130: assert.equal(actual.status, "evaluated");
131: assert.equal(
135: assert.equal(
139: assert.equal(
143: assert.equal(
147: assert.equal(
151: assert.equal(
155: assert.equal(
184: assert.equal(matrixChecks, 196);
223: assert.equal(suppressionChecks, 1176);
305: assert.equal(output.status, "held");
306: assert.equal(
319: assert.equal(output.status, "held");
320: assert.equal(
332: assert.equal(output.status, "held");
333: assert.equal(
344: assert.equal(output.status, "held");
345: assert.equal(output.reason, "eligibility_held");
353: assert.equal(output.status, "held");
354: assert.equal(
365: assert.equal(output.status, "held");
366: assert.equal(
376: assert.equal(
383: check("deterministic immutable calculation", () => {
411: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_berry_status_reference_test.js

- SHA256: B558A580E92D9FA68FB530B8E4702961761D3151C1503152D91F86121F097295
- Source lines: 681
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_status_effect
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
24: const trials = 4;
25: const scenarios = [];
132: assert.equal(scenarios.length, 423);
180: assert.equal(target.item, item);
220: assert.equal(target.maxhp, 154);
221: assert.equal(target.item, "");
222: assert.equal(target.status, "");
248: assert.equal(
253: assert.equal(target.status, options.status);
411: assert.equal(prediction.diagnosticOnly, true);
412: assert.equal(prediction.effectApplied, false);
413: assert.equal(prediction.itemConsumed, false);
414: assert.equal(prediction.stateMutationApplied, false);
415: assert.equal(prediction.executionAuthorized, false);
416: assert.equal(
633: assert.equal(scenarios.length, 423);
634: assert.equal(trials, 4);
635: assert.equal(observedItems.size, 7);
636: assert.equal(totals.comparisons, 1692);
637: assert.equal(totals.matched, 1692);
638: assert.equal(totals.mismatched, 0);
639: assert.equal(totals.held, 0);
640: assert.equal(totals.errors, 0);
641: assert.equal(totals.consumed, 260);
642: assert.equal(totals.notConsumed, 1432);
643: assert.equal(totals.statusCured, 216);
644: assert.equal(totals.confusionCured, 104);
645: assert.equal(totals.bothCured, 60);
646: assert.equal(totals.toxicResets, 48);
647: assert.equal(totals.sleepResets, 36);
648: assert.equal(totals.immediateConsumed, 48);
649: assert.equal(failureGroups.size, 0);
651: assert.equal(
669: assert.equal(category.comparisons, count);
670: assert.equal(category.matched, count);
671: assert.equal(category.mismatched, 0);
672: assert.equal(category.held, 0);
673: assert.equal(category.errors, 0);
676: assert.equal(accepted, true);
679: "PERSISTENT_STATUS_EFFECT_REFERENCE: PASS"
~~~

#### tests/gen4_berry_update_boundary_test.js

- SHA256: AEA00FBB756FDC43C9E87DA49E42A4546B4DACCD004128F1F3FD1ECCAABD7577
- Source lines: 569
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_update_boundary
- node:assert/strict

Coverage and acceptance anchors:

~~~text
79: assert.equal(result.diagnosticOnly, true);
91: assert.equal(result[key], false);
95: assert.equal(
105: assert.equal(result.outcomes.length, 0);
126: assert.equal(result.status, "evaluated");
127: assert.equal(result.outcomes.length, 1);
140: assert.equal(branch.state.own.currentHP, 109);
141: assert.equal(branch.state.enemy.currentHP, 109);
142: assert.equal(branch.state.own.item, "");
143: assert.equal(branch.state.enemy.item, "");
173: assert.equal(result.status, "evaluated");
174: assert.equal(result.outcomes.length, 2);
187: assert.equal(branch.probability, 0.5);
188: assert.equal(branch.state.own.currentHP, 109);
189: assert.equal(branch.state.enemy.currentHP, 109);
218: assert.equal(result.status, "held");
226: assert.equal(result.status, "held");
236: assert.equal(branch.state.own.currentHP, 80);
237: assert.equal(branch.state.own.item, "sitrusberry");
238: assert.equal(branch.events[0].itemConsumed, false);
248: assert.equal(branch.classification, "loss");
249: assert.equal(branch.events.length, 0);
260: assert.equal(branch.classification, "win");
261: assert.equal(branch.events.length, 0);
272: assert.equal(branch.classification, "draw");
273: assert.equal(branch.events.length, 0);
285: assert.equal(branch.classification, "ongoing");
286: assert.equal(branch.replacementRequired.own, true);
287: assert.equal(branch.replacementRequired.enemy, false);
289: assert.equal(branch.state.own.item, "sitrusberry");
290: assert.equal(branch.state.enemy.item, "");
301: assert.equal(
313: assert.equal(branch.classification, "ongoing");
323: assert.equal(branch.state.own.currentHP, 71);
324: assert.equal(branch.state.own.item, "sitrusberry");
334: assert.equal(branch.state.own.currentHP, 109);
335: assert.equal(branch.state.own.item, "");
346: assert.equal(branch.state.own.item, "sitrusberry");
347: assert.equal(branch.state.enemy.item, "");
356: assert.equal(evaluate(request).status, "held");
364: assert.equal(
381: assert.equal(result.status, "evaluated");
382: assert.equal(result.outcomes.length, 4);
393: assert.equal(branch.probability, 0.25);
394: assert.equal(branch.state.own.currentHP, 49);
395: assert.equal(branch.state.own.item, "");
421: assert.equal(result.status, "evaluated");
422: assert.equal(result.outcomes.length, 32);
425: assert.equal(branch.probability, 1 / 32);
426: assert.equal(branch.state.own.confused, true);
427: assert.equal(branch.state.enemy.confused, true);
428: assert.equal(branch.state.own.item, "");
429: assert.equal(branch.state.enemy.item, "");
453: assert.equal(result.status, "evaluated");
454: assert.equal(result.outcomes.length, 50);
462: assert.equal(branch.state.own.item, "");
463: assert.equal(branch.state.enemy.item, "");
472: assert.equal(evaluate(request).status, "held");
480: assert.equal(
511: assert.equal(branch.state.own.status, "");
512: assert.equal(branch.state.own.toxicCounter, 0);
513: assert.equal(branch.state.own.item, "");
526: assert.equal(
537: assert.equal(evaluate(request).status, "held");
540: check("deterministic transitions", () => {
562: assert.equal(core, 29);
567: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_binding_complex_reference_test.js

- SHA256: 6ED02B3C4F469FFA9FBF1908D13FC542A76A813A0561964EFFFE72B441D2C9C1
- Source lines: 637
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_binding_event
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_recovery_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
45: const scenarios = [
133: assert.equal(scenarios.length, 23);
270: assert.equal(resolvers.has(event.id), false);
391: assert.equal(battle.ended, false);
585: assert.equal(totals.battles, 368);
587: assert.equal(
595: console.log("=== COMPARISON SUMMARY ===");
614: assert.equal(scenarios.length, 23);
615: assert.equal(groups.length, 23);
616: assert.equal(totals.battles, 368);
617: assert.equal(totals.matched, 368);
618: assert.equal(totals.mismatched, 0);
619: assert.equal(totals.held, 0);
620: assert.equal(totals.errors, 0);
621: assert.equal(failures.length, 0);
623: assert.equal(
629: assert.equal(group.battles, 16, group.name);
630: assert.equal(group.matched, 16, group.name);
631: assert.equal(group.mismatched, 0, group.name);
632: assert.equal(group.held, 0, group.name);
633: assert.equal(group.errors, 0, group.name);
636: assert.equal(accepted, true);
~~~

#### tests/gen4_binding_complex_residual_test.js

- SHA256: 5F66505D9D221EA61D44B3C85D747C642A198337D44A700537DD55531AF84BB5
- Source lines: 534
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_binding_event
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_recovery_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
95: assert.equal(resolvers.has(event.id), false);
159: assert.equal(
165: assert.equal(result.outcomes.length, 1);
166: assert.equal(result.probabilitySum, 1);
167: assert.equal(result.executionAuthorized, false);
168: assert.equal(result.productionSelectionAuthorized, false);
174: assert.equal(outcome.state.own.currentHP, own);
175: assert.equal(outcome.state.enemy.currentHP, enemy);
189: function test(name, callback) {
195: test("complete schedule order", () => {
232: test("binding only", () => {
235: assert.equal(bindingState(out).duration, 3);
238: test("leftovers before binding", () => {
246: test("burn before binding", () => {
254: test("poison before binding", () => {
262: test("toxic progression before binding", () => {
268: assert.equal(out.state.own.toxicCounter, 3);
271: test("sandstorm before binding", () => {
279: test("hail before binding", () => {
287: test("weather leftovers burn binding", () => {
299: test("magic guard blocks residual damage", () => {
311: assert.equal(bindingState(out).duration, 3);
314: test("source faints from weather with reserve", () => {
321: assert.equal(activeBinding(out), false);
322: assert.equal(out.classification, "ongoing");
323: assert.equal(out.replacementRequired.enemy, true);
326: test("source final faint stops later events", () => {
334: assert.equal(out.classification, "win");
337: test("source burn faint releases binding", () => {
346: assert.equal(activeBinding(out), false);
347: assert.equal(out.replacementRequired.enemy, true);
350: test("target status faint prevents binding damage", () => {
359: assert.equal(out.replacementRequired.own, true);
365: assert.equal(events.length, 1);
366: assert.equal(events[0].resolverInvoked, false);
369: test("leftovers prevents binding faint", () => {
379: assert.equal(out.classification, "ongoing");
382: test("binding final faint", () => {
389: assert.equal(out.classification, "loss");
392: test("binding faint with reserve", () => {
398: assert.equal(out.classification, "ongoing");
399: assert.equal(out.replacementRequired.own, true);
402: test("atomic weather double final faint", () => {
412: assert.equal(out.classification, "draw");
415: test("flame orb activates after binding", () => {
421: assert.equal(out.state.own.status, "brn");
424: test("toxic orb activates after binding", () => {
430: assert.equal(out.state.own.status, "tox");
431: assert.equal(out.state.own.toxicCounter, 0);
434: test("binding final faint prevents orb activation", () => {
444: assert.equal(out.classification, "loss");
445: assert.equal(out.state.own.status, "");
448: test("ingrain before binding", () => {
456: test("aqua ring before binding", () => {
464: test("multiple recovery events before binding", () => {
476: test("binding expiration prevents damage", () => {
486: assert.equal(activeBinding(out), false);
489: test("mutual binding", () => {
497: test("mutual binding source faints first", () => {
506: assert.equal(out.replacementRequired.own, true);
509: assert.equal(passed, 27);
513: const deterministicInput = setup({
522: evaluate(deterministicInput)
526: assert.equal(
527: JSON.stringify(evaluate(deterministicInput)),
532: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_binding_direct_lifecycle_reference_test.js

- SHA256: EDF764257A85E0C3724B9E9E78EFEDE1F5A5C6B3BB6D02E94E17CE3044160433
- Source lines: 342
- Interim suite result: PASS

Dependencies:
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
117: const scenarios = [
240: assert.equal(
245: assert.equal(
268: assert.equal(
296: console.log("\n=== LIFECYCLE GROUP SUMMARY ===");
311: assert.equal(group.length, 16);
338: assert.equal(errors.length, 0);
339: assert.equal(observations.length, 64);
341: console.log("DIRECT LIFECYCLE REFERENCE: PASS");
~~~

#### tests/gen4_binding_lifecycle_reference_test.js

- SHA256: FCD4D926CEF7F1BA3525E849D8F0254168E03451DC62E56701D3A46D05A40898
- Source lines: 561
- Interim suite result: PASS

Dependencies:
- ../src/gen4_binding_lifecycle
- ../src/gen4_binding_state
- ../src/gen4_residual_binding_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
218: assert.equal(
225: assert.equal(
252: assert.equal(
258: assert.equal(result.probabilitySum, 1);
259: assert.equal(result.outcomes.length, 1);
275: assert.equal(
281: assert.equal(result.outcomes.length, 1);
296: assert.equal(
302: assert.equal(result.blockedByBinding, false);
345: assert.equal(
384: assert.equal(
400: assert.equal(
406: assert.equal(
421: assert.equal(
457: assert.equal(
462: assert.equal(
485: const scenarios = [
520: console.log("\n=== REFERENCE GROUP SUMMARY ===");
556: assert.equal(failures.length, 0);
557: assert.equal(results.length, 160);
558: assert.equal(transitions, 192);
560: console.log("SWITCH LIFECYCLE REFERENCE: PASS");
~~~

#### tests/gen4_binding_lifecycle_test.js

- SHA256: EAE15B8CDA5BDBCC542BD68C584D61DFDDC8F523D35F24FA4C74AB0CE450B859
- Source lines: 527
- Interim suite result: PASS

Dependencies:
- ../src/gen4_binding_lifecycle
- ../src/gen4_binding_state
- ../src/gen4_residual_binding_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
58: assert.equal(result.status, "evaluated");
88: assert.equal(result.status, "evaluated");
89: assert.equal(result.probabilitySum, 1);
90: assert.equal(result.outcomes.length, 1);
96: assert.equal(
108: function test(name, run) {
118: test("source departure " + sourceSide, () => {
129: assert.equal(effect(result.state, targetSide), undefined);
131: assert.equal(
136: assert.equal(
142: test("target departure " + targetSide, () => {
151: assert.equal(effect(result.state, targetSide), undefined);
153: assert.equal(
159: test("source reentry " + sourceSide, () => {
176: assert.equal(effect(returned, targetSide), undefined);
183: assert.equal(restriction.status, "evaluated");
184: assert.equal(restriction.blockedByBinding, false);
188: test("unbound switch preserves state", () => {
201: test("same species different member", () => {
210: assert.equal(result.state.enemy.species, "Blastoise");
211: assert.equal(effect(result.state, "own"), undefined);
214: test("already cleared by existing implementation", () => {
225: assert.equal(
231: test("confirmed forced switch", () => {
239: assert.equal(effect(result.state, "own"), undefined);
242: test("confirmed replacement", () => {
256: assert.equal(effect(result.state, "own"), undefined);
259: test("mutual binding cleanup", () => {
271: assert.equal(effect(result.state, "own"), undefined);
272: assert.equal(effect(result.state, "enemy"), undefined);
273: assert.equal(result.events.length, 2);
276: test("unrelated volatile preserved", () => {
295: test("config binding mirror cleared", () => {
308: assert.equal(
314: test("input immutability", () => {
328: test("unconfirmed switch held", () => {
339: test("unsupported transfer held", () => {
350: test("unknown transfer held", () => {
361: test("baton pass held", () => {
370: test("same member switch held", () => {
378: test("simultaneous switch held", () => {
390: test("entry faint held", () => {
401: test("invalid replacement held", () => {
410: test("unknown binding held", () => {
422: test("unknown incoming binding held", () => {
438: test("changed duration held", () => {
450: test("unresolved source held", () => {
463: test("residual integration", () => {
480: assert.equal(result.status, "evaluated");
482: assert.equal(
487: assert.equal(
493: test("diagnostic authorization boundaries", () => {
498: assert.equal(result.diagnosticOnly, true);
499: assert.equal(result.executionAuthorized, false);
500: assert.equal(result.formalEvidenceAuthorized, false);
501: assert.equal(result.productionSelectionAuthorized, false);
502: assert.equal(result.exactEventTimingCalculated, false);
503: assert.equal(result.switchLegalityCalculated, false);
504: assert.equal(result.residualCalculated, false);
507: assert.equal(passed, 29);
525: console.log("Deterministic replay: 300/300 PASS");
~~~

#### tests/gen4_binding_mechanics_reference_test.js

- SHA256: FD49AC07E25517C9DF30D5A98CEB4482E542067E94B4760F20423248F68ECBD3
- Source lines: 769
- Interim suite result: PASS

Dependencies:
- ../src/gen4_binding_state
- ../src/gen4_residual_binding_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
204: assert.equal(effect.source, source);
227: assert.equal(predicted.probabilitySum, 1);
482: assert.equal(
645: assert.equal(
652: assert.equal(
744: console.log("\n=== BINDING COMPARISON SUMMARY ===");
753: assert.equal(totals.battles, 1168);
755: assert.equal(
763: assert.equal(totals.errors, 0);
764: assert.equal(totals.held, 0);
765: assert.equal(totals.mismatched, 0);
766: assert.equal(totals.matched, 1168);
768: console.log("BINDING REFERENCE COMPARISON: PASS");
~~~

#### tests/gen4_binding_reapplication_reference_test.js

- SHA256: EBF038864EF31111AE2C774A2AFC6EF152792E24C34C3B7D862FA6492B2F1705
- Source lines: 106
- Interim suite result: PASS

Dependencies:
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
78: console.log("=== REAPPLICATION SUMMARY ===");
91: assert.equal(results.length, 32);
96: assert.equal(group.length, 16);
97: assert.equal(group.filter(r => r.accepted).length, 0);
98: assert.equal(group.filter(r => r.unchanged).length, 16);
101: assert.equal(results.filter(r => r.accepted).length, 0);
102: assert.equal(results.filter(r => r.unchanged).length, 32);
~~~

#### tests/gen4_binding_state_test.js

- SHA256: 55ADF432A4403511054A04ADA3C64A73BCEA9E74F86C8FE384366CE5439B0F96
- Source lines: 718
- Interim suite result: PASS

Dependencies:
- ../src/gen4_binding_state
- ../src/gen4_residual_binding_event
- ../src/gen4_residual_scheduler
- node:assert/strict

Coverage and acceptance anchors:

~~~text
23: function test(name, callback) {
79: assert.equal(result.status, "held");
80: assert.equal(result.reason, reason);
87: assert.equal(result.status, "evaluated");
102: assert.equal(result.status, "evaluated");
103: assert.equal(result.blockedByBinding, expected);
104: assert.equal(result.overallSwitchLegality, null);
105: assert.equal(result.executionAuthorized, false);
110: test("standard duration distribution", () => {
115: assert.equal(result.status, "evaluated");
116: assert.equal(result.probabilitySum, 1);
134: test("grip claw duration", () => {
154: test("grip claw disabled by " + mode, () => {
172: assert.equal(result.status, "evaluated");
173: assert.equal(result.outcomes.length, 4);
174: assert.equal(result.probabilitySum, 1);
178: test("target grip claw does not extend duration", () => {
183: assert.equal(init(state).outcomes.length, 4);
186: test("unknown source item", () => {
197: test("source item conflict", () => {
208: test("unknown item suppression", () => {
221: test("unknown ability with grip claw", () => {
235: test("initialize " + move, () => {
238: assert.equal(result.status, "evaluated");
239: assert.equal(result.outcomes.length, 4);
245: assert.equal(effect.move, move);
246: assert.equal(effect.sourceSide, "enemy");
247: assert.equal(effect.sourceMemberId, "enemy-1");
248: assert.equal(effect.boundDivisor, 16);
249: assert.equal(effect.duration, branch.duration);
250: assert.equal(branch.state.own.currentHP, 100);
255: test("reverse orientation", () => {
260: assert.equal(result.status, "evaluated");
262: assert.equal(
270: test("initialization immutable", () => {
279: test("branch isolation", () => {
285: assert.equal(
292: test("application must be confirmed", () => {
301: test("unsupported move", () => {
308: test("fainted source", () => {
319: test("fainted target", () => {
330: test("missing source identity", () => {
341: test("unknown existing binding", () => {
352: test("same move reapplication preserves binding", () => {
361: assert.equal(result.status, "evaluated");
362: assert.equal(
366: assert.equal(result.outcomes.length, 1);
367: assert.equal(result.outcomes[0].probability, 1);
368: assert.equal(result.probabilitySum, 1);
369: assert.equal(
377: test("different move reapplication preserves original move", () => {
388: assert.equal(result.status, "evaluated");
389: assert.equal(result.outcomes.length, 1);
390: assert.equal(result.outcomes[0].probability, 1);
395: test("reapplication preserves every remaining duration", () => {
406: assert.equal(result.status, "evaluated");
407: assert.equal(result.outcomes.length, 1);
408: assert.equal(result.outcomes[0].duration, duration);
409: assert.equal(
413: assert.equal(result.outcomes[0].probability, 1);
417: test("grip claw does not refresh existing duration", () => {
426: assert.equal(result.status, "evaluated");
427: assert.equal(result.outcomes.length, 1);
428: assert.equal(result.outcomes[0].duration, 2);
429: assert.equal(result.outcomes[0].probability, 1);
432: test("reapplication does not mutate original state", () => {
438: assert.equal(result.status, "evaluated");
446: test("different binding source remains held", () => {
458: test("invalid existing duration remains held", () => {
469: test("invalid existing binding move remains held", () => {
481: test("invalid existing divisor remains held", () => {
492: test("unbound switch", () => {
496: test("binding restricts switch", () => {
500: test("magic guard still restricts switch", () => {
508: test("shed shell bypasses binding restriction", () => {
516: test("klutz disables shed shell", () => {
525: test("embargo disables shed shell", () => {
537: test("unknown target item holds switch assessment", () => {
548: test("source fainted releases restriction", () => {
556: test("same species replacement releases restriction", () => {
564: test("inactive source releases restriction", () => {
572: test("unknown source activity holds", () => {
583: test("duration one still restricts before expiration", () => {
591: test("binding initialization connects to residual event", () => {
609: assert.equal(residual.status, "evaluated");
610: assert.equal(residual.outcomes.length, 1);
614: assert.equal(next.own.currentHP, 91);
616: assert.equal(
623: test("shed shell bypass does not prevent damage", () => {
638: assert.equal(result.status, "evaluated");
640: assert.equal(
646: test("duration branch probabilities preserved", () => {
667: assert.equal(residual.status, "evaluated");
678: assert.equal(damageTurns, branch.damageTurns);
686: assert.equal(totalProbability, 1);
687: assert.equal(expectedDamageTurns, 3.5);
716: console.log("Deterministic replay: 300/300 PASS");
~~~

#### tests/gen4_confusion_lifecycle_reference_test.js

- SHA256: 777C28701B080B2106FE5531D19A63F41510CA3EF8024E88B31EC6C10D5FA9EF
- Source lines: 799
- Interim suite result: PASS

Dependencies:
- ../src/gen4_confusion_lifecycle
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
124: assert.equal(
133: assert.equal(target.ignoringAbility(), true);
137: assert.equal(
160: assert.equal(output.diagnosticOnly, true);
161: assert.equal(output.executionAuthorized, false);
162: assert.equal(output.formalEvidenceAuthorized, false);
163: assert.equal(output.productionSelectionAuthorized, false);
164: assert.equal(output.selfDamageCalculated, false);
232: function test(category, name, index, trials, options, callback) {
271: test(
284: assert.equal(prediction.outcomes.length, 4);
299: assert.equal(apply(target), true);
315: assert.equal(apply(target), false);
332: test(
339: assert.equal(apply(target), true);
383: assert.equal(
388: assert.equal(
398: assert.equal(
420: assert.equal(
425: assert.equal(
438: test(
463: test(
478: assert.equal(apply(target), true);
490: test(
499: assert.equal(apply(target), true);
526: test(
584: test(
592: assert.equal(apply(target), true);
605: assert.equal(
644: assert.equal(target.item, "");
664: test(
671: assert.equal(apply(target), true);
703: assert.equal(
708: assert.equal(
763: assert.equal(accepted, true);
764: assert.equal(totals.battles, 1264);
765: assert.equal(totals.comparisons, 1776);
766: assert.equal(totals.matched, 1776);
767: assert.equal(totals.mismatched, 0);
768: assert.equal(totals.errors, 0);
769: assert.equal(totals.unexpectedHeld, 0);
770: assert.equal(totals.probabilityBranches, 4496);
771: assert.equal(totals.applicationChecks, 576);
772: assert.equal(totals.reapplicationChecks, 512);
773: assert.equal(totals.beforeMoveChecks, 160);
774: assert.equal(totals.updateChecks, 16);
775: assert.equal(totals.switchChecks, 32);
776: assert.equal(totals.berryApplicationChecks, 480);
777: assert.equal(failures.size, 0);
788: assert.equal(Object.keys(categories).length, 6);
~~~

#### tests/gen4_confusion_lifecycle_test.js

- SHA256: 7D3B4E023A7B46D4FFB87584D668548E24876F75EA3CAC430985AD064152734E
- Source lines: 607
- Interim suite result: PASS

Dependencies:
- ../src/gen4_confusion_lifecycle
- node:assert/strict

Coverage and acceptance anchors:

~~~text
87: assert.equal(output.diagnosticOnly, true);
101: assert.equal(output[key], false);
111: assert.equal(
119: assert.equal(output.outcomes.length, 0);
126: assert.equal(output.status, "evaluated");
127: assert.equal(output.outcomes.length, 1);
128: assert.equal(output.outcomes[0].probability, 1);
133: assert.equal(output.status, "evaluated");
134: assert.equal(output.outcomes.length, 1);
138: assert.equal(branch.state.confused, false);
139: assert.equal(branch.state.confusionState, null);
140: assert.equal(branch.confusionRemoved, true);
153: assert.equal(output.status, "evaluated");
154: assert.equal(output.outcomes.length, 4);
159: assert.equal(branch.probability, 0.25);
160: assert.equal(branch.state.confused, true);
161: assert.equal(branch.confusionApplied, true);
163: assert.equal(
211: assert.equal(
231: assert.equal(applicationChecks, 48);
270: assert.equal(
275: assert.equal(output.outcomes.length, 2);
278: assert.equal(branch.probability, 0.5);
280: assert.equal(
289: assert.equal(
294: assert.equal(
299: assert.equal(
304: assert.equal(
325: assert.equal(output.status, "evaluated");
334: assert.equal(checks, initial - 1);
335: assert.equal(current.confusionState, null);
372: assert.equal(output.status, "held");
383: assert.equal(output.status, "held");
395: assert.equal(output.outcomes.length, 2);
466: assert.equal(output.status, "held");
478: assert.equal(output.status, "held");
489: assert.equal(output.status, "held");
501: assert.equal(output.status, "held");
510: assert.equal(
540: assert.equal(
558: assert.equal(
570: assert.equal(
576: check("deterministic transitions", () => {
595: assert.equal(durationChecks, 4);
596: assert.equal(applicationChecks, 48);
597: assert.equal(actionChecks, 5);
598: assert.equal(removalChecks, 11);
605: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_ability_suppression_test.js

- SHA256: B921D4E495378A042645C7C99AF9C88EA2257124AE5F575F2A77E198F2BE5427
- Source lines: 314
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_effective_ability
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
40: assert.equal(
194: assert.equal(
200: assert.equal(
207: assert.equal(
254: assert.equal(p.currentHP,hp);
255: assert.equal(p.status,status);
256: assert.equal(p.item,item);
257: assert.equal(p.ability,ability);
259: assert.equal(
264: assert.equal(
268: assert.equal(
298: assert.equal(result.status,"held");
304: assert.equal(helperChecks,31);
305: assert.equal(adapterChecks,160);
306: assert.equal(heldChecks,24);
307: assert.equal(immutabilityChecks,215);
~~~

#### tests/gen4_residual_berry_compatibility_test.js

- SHA256: 489C17B94CEEC6AEAD2814C793D8EB0A24E0ECD9C53066F309410AC047299AA6
- Source lines: 391
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- ../src/gen4_berry_eligibility
- ../src/gen4_residual_binding_event
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_recovery_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
166: assert.equal(
173: assert.equal(expected.status, "evaluated");
175: assert.equal(
184: assert.equal(a.probability, b.probability);
196: assert.equal(Array.isArray(SUPPORTED_BERRIES), true);
203: assert.equal(SUPPORTED_BERRIES.length, 21);
217: assert.equal(data.exists, true);
218: assert.equal(data.isBerry, true);
223: /^on.*(Residual|Weather)/.test(key) &&
227: assert.equal(residualCallbacks.length, 0);
324: assert.equal(result.status, "evaluated");
325: assert.equal(result.outcomes.length, 1);
329: assert.equal(branch.state.own.currentHP, 62);
330: assert.equal(branch.state.enemy.currentHP, 81);
331: assert.equal(branch.state.own.item, item);
332: assert.equal(branch.classification, "ongoing");
333: assert.equal(result.probabilitySum, 1);
352: assert.equal(result.status, "held");
365: assert.equal(result.status, "held");
370: assert.equal(callbackChecks, 21);
371: assert.equal(compatibility, 126);
372: assert.equal(sideChecks, 630);
373: assert.equal(thresholdChecks, 756);
374: assert.equal(specialChecks, 15);
375: assert.equal(unknownChecks, 3);
376: assert.equal(suppressionChecks, 189);
377: assert.equal(scheduleChecks, 21);
~~~

#### tests/gen4_residual_binding_event_test.js

- SHA256: 0F6FA611F345B1DBE69264304B3213CC256A70EFD27787FA23E2E8398174EAD9
- Source lines: 607
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_binding_event
- ../src/gen4_residual_scheduler
- node:assert/strict

Coverage and acceptance anchors:

~~~text
17: function test(name, callback) {
87: assert.equal(result.status, "evaluated");
88: assert.equal(result.outcomes.length, 1);
89: assert.equal(result.outcomes[0].probability, 1);
98: assert.equal(result.status, "held");
99: assert.equal(result.reason, reason);
113: test("event ordering", () => {
125: assert.equal(event.order, 10);
126: assert.equal(event.subOrder, 9);
127: assert.equal(event.mode, "individual");
131: test("invalid event ordering rejected", () => {
145: test("binding move " + move, () => {
152: assert.equal(result.state.own.currentHP, 91);
153: assert.equal(
157: assert.equal(effect(result.state).duration, 3);
161: test("input remains immutable", () => {
170: test("no binding", () => {
180: test("explicit inactive binding", () => {
191: test("fainted target skipped", () => {
196: assert.equal(
202: test("minimum damage", () => {
209: assert.equal(
215: test("base max HP used", () => {
221: assert.equal(
227: test("lethal damage clamps HP", () => {
234: assert.equal(result.state.own.currentHP, 0);
235: assert.equal(result.state.own.config.curHP, 0);
236: assert.equal(result.state.own.fainted, true);
237: assert.equal(effect(result.state), undefined);
240: test("expiration before damage", () => {
247: assert.equal(result.state.own.currentHP, 100);
248: assert.equal(effect(result.state), undefined);
249: assert.equal(
255: test("magic guard preserves duration progression", () => {
262: assert.equal(result.state.own.currentHP, 100);
263: assert.equal(effect(result.state).duration, 3);
266: test("shed shell does not prevent damage", () => {
271: assert.equal(
277: test("source fainted", () => {
285: assert.equal(result.state.own.currentHP, 100);
286: assert.equal(effect(result.state), undefined);
289: test("source replaced by same species", () => {
296: assert.equal(result.state.own.currentHP, 100);
297: assert.equal(effect(result.state), undefined);
300: test("source inactive", () => {
305: assert.equal(
311: test("source active turns zero", () => {
316: assert.equal(
322: test("source identity unknown", () => {
333: test("source activity unknown", () => {
344: test("unknown binding state", () => {
355: test("boolean binding rejected", () => {
366: test("unknown duration", () => {
377: test("invalid duration", () => {
388: test("unsupported divisor", () => {
399: test("unsupported move", () => {
410: test("invalid source side", () => {
421: test("unknown ability", () => {
432: test("ability conflict", () => {
443: test("suppressed ability held", () => {
454: test("base max HP unknown", () => {
465: test("reverse binding orientation", () => {
481: assert.equal(result.state.enemy.currentHP, 91);
482: assert.equal(result.state.own.currentHP, 100);
486: test("duration sequence " + duration, () => {
507: assert.equal(damageTurns, duration - 1);
508: assert.equal(effect(state), undefined);
512: test("scheduler integration", () => {
527: assert.equal(result.status, "evaluated");
528: assert.equal(result.outcomes.length, 1);
529: assert.equal(
533: assert.equal(result.diagnosticOnly, true);
534: assert.equal(result.executionAuthorized, false);
537: test("scheduler terminal result", () => {
554: assert.equal(result.status, "evaluated");
555: assert.equal(result.lossChance, 1);
571: assert.equal(
585: assert.equal(arithmeticCases, 714);
605: console.log("Deterministic replay: 300/300 PASS");
~~~

#### tests/gen4_residual_embargo_event_test.js

- SHA256: 81BE7F9B5F7D358A0BB072A89009F7EF10BFA1807327912EA5E2D1F5D10BC038
- Source lines: 673
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_embargo_event
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_scheduler
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
35: let deterministicChecks = 0;
37: function test(name, callback) {
125: assert.equal(
131: assert.equal(result.outcomes.length,1);
132: assert.equal(result.outcomes[0].probability,1);
137: test("reference metadata",() => {
140: assert.equal(INITIAL_DURATION,5);
141: assert.equal(condition.duration,5);
142: assert.equal(condition.onResidualOrder,10);
143: assert.equal(condition.onResidualSubOrder,18);
146: test("event construction",() => {
165: test("reverse event order",() => {
174: test("invalid orders",() => {
185: test("inactive unchanged",() => {
191: test("duration decrement",() => {
195: assert.equal(
199: assert.equal(result.own.embargo,true);
202: test("expiration",() => {
205: assert.equal(result.own.embargo,false);
207: assert.equal(
212: assert.equal(result.own.item,"sitrusberry");
213: assert.equal(result.own.currentHP,60);
216: test("fainted skipped",() => {
225: test("missing duration held",() => {
231: assert.equal(result.status,"held");
232: assert.equal(
238: test("unknown activity held",() => {
239: assert.equal(
247: test("boolean volatile held",() => {
248: assert.equal(
257: test("conflicting active state held",() => {
258: assert.equal(
266: test("conflicting inactive state held",() => {
267: assert.equal(
278: test("invalid durations held",() => {
282: assert.equal(
291: test("unknown volatile activity held",() => {
292: assert.equal(
306: test("invalid volatile container held",() => {
307: assert.equal(
315: test("inactive volatile unchanged",() => {
325: test("volatile only supported",() => {
332: assert.equal(result.own.embargo,true);
333: assert.equal(
338: test("unknown complete state held",() => {
344: assert.equal(
350: test("other volatile preserved",() => {
364: test("independent item suppression preserved",() => {
369: assert.equal(result.own.embargo,false);
370: assert.equal(result.own.itemSuppressed,true);
373: test("Klutz preserved",() => {
378: assert.equal(result.own.ability,"Klutz");
379: assert.equal(result.own.embargo,false);
382: test("ability suppression preserved",() => {
388: assert.equal(result.own.abilitySuppressed,true);
391: test("field unchanged",() => {
402: test("opponent unchanged",() => {
416: test("enemy event",() => {
426: assert.equal(result.enemy.embargo,false);
430: test("invalid event held",() => {
438: assert.equal(
445: test("invalid HP held",() => {
447: assert.equal(
456: test("result independent of input",() => {
462: assert.equal(
467: test("repeated inactive event unchanged",() => {
495: assert.equal(
501: assert.equal(
507: assert.equal(
592: assert.equal(result.status,"evaluated");
593: assert.equal(result.probabilitySum,1);
594: assert.equal(result.outcomes.length,1);
615: assert.equal(own.currentHP,60);
616: assert.equal(own.item,item);
617: assert.equal(own.embargo,duration > 1);
629: assert.equal(own.status,expectedStatus);
631: assert.equal(
636: assert.equal(
656: deterministicChecks++;
659: assert.equal(core,30);
660: assert.equal(durationChecks,30);
661: assert.equal(suppressionChecks,24);
662: assert.equal(schedulerChecks,24);
663: assert.equal(deterministicChecks,300);
669: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_embargo_reference_test.js

- SHA256: DFA74E822D5249F634BF3244AAAB575A20015A04410AF73CFD53C87DFC6C2416
- Source lines: 621
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_embargo_event
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_scheduler
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
209: assert.equal(
215: assert.equal(result.outcomes.length,1);
216: assert.equal(result.probabilitySum,1);
221: const scenarios = [];
334: assert.equal(
399: assert.equal(residualCount,1);
423: assert.equal(
428: assert.equal(
447: assert.equal(
472: assert.equal(
477: assert.equal(
489: assert.equal(
494: assert.equal(
515: assert.equal(
522: assert.equal(
604: assert.equal(scenarios.length,64);
605: assert.equal(stats.battles,512);
606: assert.equal(stats.comparisons,512);
607: assert.equal(stats.errors,0);
608: assert.equal(stats.mismatched,0);
609: assert.equal(stats.matched,512);
610: assert.equal(stats.durationChecks,512);
611: assert.equal(stats.expirationChecks,160);
612: assert.equal(stats.remainingChecks,352);
613: assert.equal(stats.itemOrderChecks,144);
614: assert.equal(stats.orbOrderChecks,144);
615: assert.equal(stats.berryUpdateChecks,144);
616: assert.equal(stats.klutzChecks,144);
617: assert.equal(stats.suppressedKlutzChecks,144);
618: assert.equal(stats.immutabilityChecks,512);
620: console.log("EMBARGO_NATURAL_REFERENCE: PASS");
~~~

#### tests/gen4_residual_handler_order_test.js

- SHA256: 8016DF43DB56342400381025DCEB28C9E5C880D173F2CE6D17978157FF04F0EF
- Source lines: 412
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_handler_order
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
14: function test(name,fn) {
66: assert.equal(result.status,"evaluated");
67: assert.equal(result.outcomes.length,1);
69: assert.equal(result.probabilitySum,1);
80: assert.equal(result.status,"held");
81: assert.equal(result.reason,reason);
83: assert.equal(result.handlerOrderCalculated,false);
86: test("Own faster",()=>{
90: test("Enemy faster",()=>{
96: test("Trick Room",()=>{
110: test("Independent equal groups",()=>{
116: assert.equal(result.status,"evaluated");
117: assert.equal(result.outcomes.length,4);
118: assert.equal(result.tieGroups.length,2);
119: assert.equal(result.probabilitySum,1);
137: test("Equal speed in Trick Room",()=>{
144: assert.equal(result.outcomes.length,4);
145: assert.equal(result.probabilitySum,1);
148: test("Weather precedes individual handlers",()=>{
159: test("Priority precedes speed",()=>{
166: test("Effect order breaks complete tie",()=>{
177: test("Three-way tie",()=>{
188: assert.equal(result.outcomes.length,6);
189: assert.equal(
200: test("Empty schedule",()=>{
206: test("Exact branch budget",()=>{
211: assert.equal(
216: test("Insufficient branch budget",()=>{
223: test("Large tie held before expansion",()=>{
232: test("Unknown speed evidence",()=>{
238: test("Unknown handler metadata",()=>{
244: test("Unknown Trick Room",()=>{
250: test("Negative unsigned speed",()=>{
256: test("Zero speed",()=>{
262: test("Duplicate event",()=>{
268: test("Invalid individual side",()=>{
274: test("Invalid atomic side",()=>{
280: test("Invalid priority",()=>{
286: test("Missing metadata",()=>{
292: test("Unknown event property",()=>{
298: test("Invalid branch limit",()=>{
304: test("Diagnostic authorization",()=>{
307: assert.equal(result.diagnosticOnly,true);
308: assert.equal(result.handlerOrderCalculated,true);
322: assert.equal(result[key],false,key);
326: test("Independent output schedules",()=>{
350: test("Showdown comparator agreement",()=>{
370: assert.equal(
382: let deterministic=0;
384: test("Deterministic enumeration",()=>{
397: deterministic++;
401: assert.equal(passed,29);
402: assert.equal(comparatorChecks,72900);
403: assert.equal(deterministic,300);
409: console.log("Deterministic checks: "+
410: deterministic+"/300 PASS");
~~~

#### tests/gen4_residual_item_event_test.js

- SHA256: 68F272512C087984EA2CDDE954E7925128597234F03418582796D54A88A663FA
- Source lines: 636
- Interim suite result: PASS

Dependencies:
- ../src/end_turn_v06
- ../src/gen4_residual_item_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
105: function test(name,fn) {
112: assert.equal(result.status,"evaluated");
113: assert.equal(result.probabilitySum,1);
119: assert.equal(result.expectedOwnHP,own);
120: assert.equal(result.expectedEnemyHP,enemy);
123: test("no held item",() => {
127: test("leftovers recovery",() => {
131: test("leftovers full HP cap",() => {
138: test("leftovers minimum recovery",() => {
146: test("black sludge poison recovery",() => {
154: test("black sludge non poison damage",() => {
160: test("black sludge magic guard immunity",() => {
168: test("leftovers magic guard recovery",() => {
176: test("black sludge effective poison type",() => {
183: test("klutz suppresses leftovers",() => {
191: test("klutz suppresses black sludge",() => {
199: test("embargo suppresses held item",() => {
206: test("explicit item suppression",() => {
213: test("unknown suppression holds",() => {
214: assert.equal(
223: test("unknown item holds",() => {
224: assert.equal(
232: test("unknown item evidence holds",() => {
233: assert.equal(
242: test("item conflict holds",() => {
243: assert.equal(
252: test("unsupported berry holds",() => {
253: assert.equal(
261: test("unknown ability holds",() => {
262: assert.equal(
271: test("confirmed ability suppression is evaluated",() => {
272: assert.equal(
281: test("unknown ability suppression holds",() => {
283: assert.equal(
293: test("heal block interaction holds",() => {
294: assert.equal(
303: test("invalid effective type holds",() => {
304: assert.equal(
313: test("held item does not apply status damage",() => {
321: assert.equal(
327: test("held item precedes burn",() => {
336: test("weather precedes held item",() => {
344: test("weather faint prevents recovery",() => {
353: assert.equal(r.lossChance,1);
356: test("weather item and status sequence",() => {
366: test("held item can prevent burn faint",() => {
376: assert.equal(r.ongoingChance,1);
379: test("black sludge own first terminal",() => {
389: assert.equal(r.lossChance,1);
392: test("black sludge enemy first terminal",() => {
404: assert.equal(r.winChance,1);
407: test("black sludge double faint with reserves",() => {
427: test("fainted active cannot recover",() => {
436: test("orb activation is not applied",() => {
444: assert.equal(
449: assert.equal(
456: test("passive item has no effect at this order",() => {
470: test("config HP synchronization",() => {
482: assert.equal(
487: test("item is not consumed",() => {
494: assert.equal(
499: test("invalid event order rejected",() => {
508: test("input immutability",() => {
529: test("diagnostic authorization boundaries",() => {
536: assert.equal(r.diagnosticOnly,true);
537: assert.equal(r.executionAuthorized,false);
538: assert.equal(r.formalEvidenceAuthorized,false);
539: assert.equal(r.productionSelectionAuthorized,false);
540: assert.equal(r.battleResultCalculated,false);
541: assert.equal(r.residualCalculated,false);
544: assert.equal(passed,40);
591: assert.equal(
604: assert.equal(comparisons,360);
632: console.log("\n=== ITEM EVENT SUMMARY ===");
634: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_orb_event_test.js

- SHA256: A6AC8CB4D744E43A9E332BFDD567E1BAB44BEBDAED696EF7C14A093AA2A25F07
- Source lines: 719
- Interim suite result: PASS

Dependencies:
- ../src/end_turn_v06
- ../src/gen4_residual_item_event
- ../src/gen4_residual_orb_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
104: function test(name,fn) {
111: assert.equal(result.status,"evaluated");
112: assert.equal(result.probabilitySum,1);
122: assert.equal(p.status,expected);
123: assert.equal(p.currentHP,hp);
127: test("no item",() => {
131: test("flame orb activation",() => {
136: assert.equal(p.item,"flameorb");
139: test("toxic orb activation",() => {
144: assert.equal(p.toxicCounter,0);
145: assert.equal(p.item,"toxicorb");
148: test("existing status is preserved",() => {
164: test("existing toxic counter is preserved",() => {
171: assert.equal(p.toxicCounter,5);
174: test("fire type immunity",() => {
182: test("poison type immunity",() => {
190: test("steel type immunity",() => {
198: test("water veil immunity",() => {
206: test("immunity ability",() => {
214: test("leaf guard in sunlight",() => {
228: test("leaf guard without sunlight",() => {
236: test("cloud nine suppresses leaf guard",() => {
249: test("air lock suppresses leaf guard",() => {
262: test("fainted cloud nine cannot suppress",() => {
277: test("explicit weather suppression",() => {
290: test("magic guard allows burn",() => {
298: test("magic guard allows toxic",() => {
306: test("poison heal allows toxic",() => {
314: test("klutz suppresses orb",() => {
322: test("embargo suppresses orb",() => {
329: test("explicit item suppression",() => {
336: test("unknown suppression holds",() => {
337: assert.equal(evaluate({
343: test("unknown item holds",() => {
344: assert.equal(evaluate({
349: test("unknown item evidence holds",() => {
350: assert.equal(evaluate({
356: test("item conflict holds",() => {
357: assert.equal(evaluate({
363: test("unknown ability holds",() => {
364: assert.equal(evaluate({
370: test("confirmed ability suppression is evaluated",() => {
371: assert.equal(evaluate({
377: test("unknown ability suppression holds",() => {
379: assert.equal(evaluate({
386: test("unknown status holds",() => {
387: assert.equal(evaluate({
393: test("status conflict holds",() => {
394: assert.equal(evaluate({
401: test("unknown weather holds",() => {
402: assert.equal(evaluate({
409: test("weather expiration holds",() => {
410: assert.equal(evaluate({
420: test("external status prevention holds",() => {
421: assert.equal(evaluate({
427: test("invalid effective types hold",() => {
428: assert.equal(evaluate({
434: test("unsupported berry holds",() => {
435: assert.equal(evaluate({
440: test("effective fire type immunity",() => {
447: test("fainted active cannot activate orb",() => {
456: test("new burn causes no same turn damage",() => {
464: test("new toxic causes no same turn damage",() => {
471: assert.equal(p.toxicCounter,0);
474: test("next turn burn damage",() => {
483: test("next turn toxic damage",() => {
492: assert.equal(p.toxicCounter,1);
495: test("poison heal begins on next turn",() => {
514: test("both orbs activate",() => {
526: assert.equal(o.state.own.status,"brn");
527: assert.equal(o.state.enemy.status,"tox");
528: assert.equal(o.state.own.currentHP,100);
529: assert.equal(o.state.enemy.currentHP,100);
532: test("terminal status damage prevents later orb",() => {
545: assert.equal(o.state.own.currentHP,0);
546: assert.equal(o.state.enemy.status,"");
547: assert.equal(o.classification,"loss");
550: test("config status synchronization",() => {
561: assert.equal(p.config.status,"tox");
562: assert.equal(p.config.toxicCounter,0);
563: assert.equal(p.config.curHP,100);
564: assert.equal(p.config.item,"toxicorb");
567: test("unrelated weather effects are isolated",() => {
577: test("invalid event order rejected",() => {
586: test("input immutability",() => {
607: test("diagnostic authorization boundaries",() => {
614: assert.equal(r.diagnosticOnly,true);
615: assert.equal(r.executionAuthorized,false);
616: assert.equal(r.formalEvidenceAuthorized,false);
617: assert.equal(r.productionSelectionAuthorized,false);
618: assert.equal(r.battleResultCalculated,false);
619: assert.equal(r.residualCalculated,false);
664: assert.equal(
670: assert.equal(
675: assert.equal(
685: assert.equal(comparisons,360);
715: console.log("\n=== ORB EVENT SUMMARY ===");
717: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_ordered_schedule_reference_test.js

- SHA256: 3982ACE6B461088ABD8F2E2305231FE7ABCA823696C57EE8D37D2AFBDCCE02B1
- Source lines: 463
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_item_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
35: deterministic:0
40: const scenarios=[
315: counts.deterministic++;
348: assert.equal(residualCalls,1);
355: assert.equal(
461: console.log("ORDERED_SCHEDULE_REFERENCE: PASS");
~~~

#### tests/gen4_residual_ordered_schedule_test.js

- SHA256: BF6A4BE1B4459992E6579B8AC10A543EED5B83C2CF42BFAF417EB42D4AEF6B6A
- Source lines: 318
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_scheduler
- node:assert/strict

Coverage and acceptance anchors:

~~~text
13: function test(name,fn) {
84: assert.equal(r.status,"evaluated",JSON.stringify(r));
86: assert.equal(r.productionSelectionAuthorized,false);
87: assert.equal(r.executionAuthorized,false);
98: test("legacy accepted",()=>{
105: assert.equal(r.status,"evaluated");
106: assert.equal(r.orderSource,"caller_supplied");
109: test("legacy rejects modern order",()=>{
119: test("legacy rejects bypass field",()=>{
127: test("own faster",()=>{
135: test("enemy faster",()=>{
145: test("trick room",()=>{
155: test("independent ties",()=>{
159: assert.equal(r.outcomes.length,4);
161: assert.equal(new Set(
166: test("event metadata preserved",()=>{
177: test("terminal own",()=>{
179: assert.equal(r.lossChance,1);
180: assert.equal(r.expectedEnemyHP,90);
181: assert.equal(r.outcomes[0].events.length,2);
184: test("terminal enemy",()=>{
188: assert.equal(r.winChance,1);
189: assert.equal(r.expectedOwnHP,90);
192: test("replacement",()=>{
194: assert.equal(r.winChance,1);
195: assert.equal(r.expectedOwnHP,0);
198: test("ongoing replacement",()=>{
205: assert.equal(r.ongoingChance,1);
206: assert.equal(r.outcomes[0].replacementRequired.own,true);
209: test("tie terminal probability",()=>{
213: assert.equal(r.winChance,0.5);
214: assert.equal(r.lossChance,0.5);
217: test("resolver probability multiplication",()=>{
232: assert.equal(r.outcomes.length,8);
233: assert.equal(r.expectedOwnHP,89.25);
236: test("unknown speed",()=>{
244: assert.equal(r.status,"held");
245: assert.equal(calls,0);
248: test("unknown metadata",()=>{
251: assert.equal(run(i).status,"held");
254: test("unknown party",()=>{
256: assert.equal(r.status,"held");
257: assert.equal(r.outcomes.length,0);
260: test("resolver hold",()=>{
262: assert.equal(r.status,"held");
263: assert.equal(r.outcomes.length,0);
266: test("small branch budget",()=>{
268: assert.equal(r.status,"held");
271: test("global branch budget",()=>{
276: assert.equal(run(i).status,"held");
279: test("invalid budget",()=>{
280: assert.equal(
286: test("unknown input field",()=>{
287: assert.equal(
293: test("initial terminal",()=>{
301: assert.equal(r.lossChance,1);
302: assert.equal(calls,0);
305: test("determinism",()=>{
316: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_recovery_event_test.js

- SHA256: F84541D94D6D19A06B60CCB7619AB608014349620FBC8AAFEB1F18C042F7C917
- Source lines: 542
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_recovery_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
21: function test(name, fn) {
67: assert.equal(result.status, "evaluated");
68: assert.equal(result.outcomes.length, 1);
69: assert.equal(result.probabilitySum, 1);
77: assert.equal(value.state.own.currentHP, own);
78: assert.equal(value.state.enemy.currentHP, enemy);
84: assert.equal(result.status, "held");
85: assert.equal(result.outcomes.length, 0);
88: test("event inventory and order", () => {
93: assert.equal(events.length, 6);
106: test("invalid order rejected", () => {
112: test("no continuous effects", () => {
116: test("Ingrain", () => {
120: test("Aqua Ring", () => {
124: test("Aqua Ring alias", () => {
128: test("volatile recovery representation", () => {
137: test("Ingrain and Aqua Ring", () => {
144: test("both sides recover", () => {
151: test("Big Root Ingrain", () => {
158: test("Big Root Aqua Ring", () => {
165: test("Big Root truncation", () => {
174: test("Big Root remaining HP reference matrix", () => {
193: test("Heal Block Big Root Ingrain", () => {
201: test("Heal Block Big Root Aqua Ring", () => {
209: test("Heal Block Big Root Liquid Ooze", () => {
218: test("Heal Block Liquid Ooze full recipient", () => {
228: test("recovery capped at max HP", () => {
236: test("Heal Block Ingrain", () => {
243: test("Heal Block Aqua Ring", () => {
250: test("Klutz disables Big Root", () => {
258: test("Leech Seed baseline", () => {
262: test("Leech Seed opposite direction", () => {
269: test("Leech Seed volatile representation", () => {
279: test("Leech Seed Big Root", () => {
285: test("Big Root on seeded target has no bonus", () => {
291: test("Leech Seed low remaining HP", () => {
297: test("Leech Seed low HP Big Root", () => {
305: test("Leech Seed recipient HP cap", () => {
311: test("Leech Seed full HP recipient", () => {
317: test("Liquid Ooze", () => {
323: test("Liquid Ooze Big Root", () => {
331: test("Magic Guard blocks seed damage", () => {
337: test("Magic Guard blocks Liquid Ooze damage", () => {
345: test("Heal Block prevents seed recovery", () => {
351: test("Liquid Ooze and Heal Block prevents transfer", () => {
359: test("fainted recipient receives no seed transfer", () => {
367: test("seed final faint retains completed recovery", () => {
372: assert.equal(value.classification, "loss");
375: test("Liquid Ooze simultaneous final faint", () => {
383: assert.equal(value.classification, "draw");
386: test("Liquid Ooze double faint with reserves", () => {
397: assert.equal(value.classification, "ongoing");
405: test("Ingrain before Leech Seed", () => {
412: test("both recovery effects before Leech Seed", () => {
420: test("Leech Seed before burn", () => {
439: test("unknown seed source held", () => {
445: test("incorrect seed source held", () => {
452: test("unknown effect state held", () => {
458: test("conflicting effect state held", () => {
465: test("unknown ability held", () => {
471: test("ability suppression held", () => {
477: test("item suppression held", () => {
485: test("unsupported berry interaction held", () => {
491: test("HP synchronization", () => {
497: assert.equal(value.state.own.config.curHP, 109);
500: test("input immutability", () => {
512: test("diagnostic authorization flags", () => {
515: assert.equal(result.diagnosticOnly, true);
516: assert.equal(result.executionAuthorized, false);
517: assert.equal(result.formalEvidenceAuthorized, false);
518: assert.equal(result.productionSelectionAuthorized, false);
519: assert.equal(result.turnOutcomeCalculated, false);
520: assert.equal(result.battleResultCalculated, false);
528: assert.equal(
536: console.log("\n=== RECOVERY EVENT TEST SUMMARY ===");
539: console.log("Deterministic replay: 300/300 PASS");
~~~

#### tests/gen4_residual_recovery_reference_test.js

- SHA256: 0E48DDF0A3A4A545FA73C5610BDE3675E672FC772B77FF39A4FDEBF95AC98207
- Source lines: 769
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_item_event
- ../src/gen4_residual_recovery_event
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict
- pokemon-showdown

Coverage and acceptance anchors:

~~~text
34: const scenarios = [];
321: assert.equal(
327: assert.equal(
619: .test(line)
636: const trials = 8;
705: assert.equal(total, scenarios.length * trials);
707: console.log("\n=== RECOVERY REFERENCE SUMMARY ===");
719: "Reference agreement: " +
731: console.log("Probability calibration: NOT VALIDATED");
732: console.log("Independent cartridge validation: NOT COMPLETED");
735: assert.equal(
741: assert.equal(
747: assert.equal(trials, 8);
748: assert.equal(total, 440);
755: assert.equal(
761: assert.equal(totals.EXPECTED_HELD, 0);
762: assert.equal(totals.UNEXPECTED_HELD, 0);
763: assert.equal(totals.MISMATCH, 0);
764: assert.equal(totals.ERROR, 0);
767: console.log("Strict reference agreement: 440/440 PASS");
768: console.log("RECOVERY REFERENCE REGRESSION: PASS");
~~~

#### tests/gen4_residual_scheduler_test.js

- SHA256: 5924C659B30BD487252E251138CC1380FD7E34D02A66FB348C17EB9CFF0DD6C1
- Source lines: 473
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_scheduler
- node:assert/strict

Coverage and acceptance anchors:

~~~text
81: function test(name, fn) {
87: test("empty schedule",() => {
89: assert.equal(r.status,"evaluated");
90: assert.equal(r.ongoingChance,1);
91: assert.equal(r.expectedOwnHP,100);
94: test("individual event",() => {
99: assert.equal(r.expectedOwnHP,90);
100: assert.equal(r.expectedEnemyHP,100);
103: test("atomic double final faint",() => {
111: assert.equal(r.drawChance,1);
112: assert.equal(r.expectedOwnHP,0);
113: assert.equal(r.expectedEnemyHP,0);
116: test("individual own first terminal stop",() => {
125: assert.equal(r.lossChance,1);
126: assert.equal(r.expectedEnemyHP,5);
127: assert.equal(r.outcomes[0].events.length,1);
130: test("individual enemy first terminal stop",() => {
139: assert.equal(r.winChance,1);
140: assert.equal(r.expectedOwnHP,5);
143: test("atomic double faint with reserves",() => {
151: assert.equal(r.ongoingChance,1);
159: test("atomic double faint own reserve only",() => {
167: assert.equal(r.winChance,1);
175: test("individual double faint with reserves",() => {
184: assert.equal(r.ongoingChance,1);
185: assert.equal(r.expectedOwnHP,0);
186: assert.equal(r.expectedEnemyHP,0);
189: test("already terminal before residual",() => {
195: assert.equal(r.lossChance,1);
196: assert.equal(r.outcomes[0].events.length,0);
199: test("skip fainted active with reserve",() => {
205: assert.equal(r.ongoingChance,1);
207: assert.equal(
213: test("unknown bench with living active",() => {
219: assert.equal(r.ongoingChance,1);
222: test("unknown bench after faint holds",() => {
228: assert.equal(r.status,"held");
229: assert.equal(r.outcomes.length,0);
230: assert.equal(r.score,null);
233: test("unknown bench before schedule holds",() => {
239: assert.equal(r.status,"held");
265: test("probability split",() => {
271: assert.equal(r.outcomes.length,2);
276: test("multiply independent branches",() => {
285: assert.equal(r.outcomes.length,4);
294: test("terminal probability branch preserved",() => {
313: test("unsupported event holds",() => {
319: assert.equal(r.status,"held");
320: assert.equal(r.residualScheduleCalculated,false);
323: test("branch budget holds",() => {
329: assert.equal(r.reason,"branch_budget_exceeded");
332: test("invalid probability rejected",() => {
346: test("invalid HP rejected",() => {
356: test("maxHP change rejected",() => {
366: test("revival rejected",() => {
378: test("unordered schedule rejected",() => {
388: test("duplicate event rejected",() => {
398: test("invalid bench rejected",() => {
405: test("input remains immutable",() => {
418: test("atomic coupled damage and healing",() => {
435: assert.equal(r.lossChance,1);
436: assert.equal(r.expectedEnemyHP,35);
439: test("diagnostic authorization boundaries",() => {
442: assert.equal(r.diagnosticOnly,true);
443: assert.equal(r.executionAuthorized,false);
444: assert.equal(r.formalEvidenceAuthorized,false);
445: assert.equal(r.productionSelectionAuthorized,false);
446: assert.equal(r.turnOutcomeCalculated,false);
447: assert.equal(r.battleResultCalculated,false);
448: assert.equal(r.residualCalculated,false);
451: const deterministicInput = input([
457: deterministicInput,split
462: evaluate(deterministicInput,split),
467: assert.equal(passed,28);
469: console.log("\n=== SCHEDULER TEST SUMMARY ===");
471: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_status_event_test.js

- SHA256: CBB1FDFC289492BB8D6FC94FBF51B9B38F8866DF50D16C5FFF48077BDFB4EE36
- Source lines: 474
- Interim suite result: PASS

Dependencies:
- ../src/end_turn_v06
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/status_residual
- node:assert/strict

Coverage and acceptance anchors:

~~~text
54: function test(name,fn) {
61: assert.equal(result.status,"evaluated");
62: assert.equal(result.probabilitySum,1);
66: test("no status damage",() => {
69: assert.equal(r.expectedOwnHP,100);
72: test("burn",() => {
75: assert.equal(r.expectedOwnHP,81);
78: test("ordinary poison",() => {
81: assert.equal(r.expectedOwnHP,81);
84: test("toxic first turn",() => {
92: assert.equal(r.expectedOwnHP,145);
93: assert.equal(o.state.own.toxicCounter,1);
96: test("toxic reference rounding",() => {
105: assert.equal(r.expectedOwnHP,127);
106: assert.equal(o.state.own.toxicCounter,3);
109: test("toxic counter cap",() => {
118: assert.equal(r.expectedOwnHP,19);
119: assert.equal(o.state.own.toxicCounter,15);
122: test("heatproof burn",() => {
132: assert.equal(r.expectedOwnHP,134);
135: test("magic guard burn",() => {
142: assert.equal(r.expectedOwnHP,100);
145: test("magic guard toxic counter",() => {
154: assert.equal(r.expectedOwnHP,100);
155: assert.equal(o.state.own.toxicCounter,3);
158: test("poison heal toxic",() => {
170: assert.equal(r.expectedOwnHP,76);
171: assert.equal(o.state.own.toxicCounter,5);
174: test("poison heal ordinary poison",() => {
181: assert.equal(r.expectedOwnHP,119);
184: test("poison heal capped at max HP",() => {
192: assert.equal(r.expectedOwnHP,154);
195: test("paralysis sleep freeze have no HP residual",() => {
199: assert.equal(r.expectedOwnHP,100);
203: test("own first double burn terminal",() => {
211: assert.equal(r.lossChance,1);
212: assert.equal(r.expectedOwnHP,0);
213: assert.equal(r.expectedEnemyHP,5);
216: test("enemy first double burn terminal",() => {
225: assert.equal(r.winChance,1);
226: assert.equal(r.expectedOwnHP,5);
227: assert.equal(r.expectedEnemyHP,0);
230: test("double burn with reserves",() => {
239: assert.equal(r.ongoingChance,1);
247: test("fainted active does not receive damage",() => {
256: assert.equal(r.expectedOwnHP,0);
258: assert.equal(
264: test("missing effective ability holds",() => {
270: assert.equal(r.status,"held");
273: test("unknown toxic counter holds",() => {
279: assert.equal(r.status,"held");
282: test("invalid toxic counter rejected",() => {
289: test("unsupported status holds",() => {
291: assert.equal(r.status,"held");
294: test("ability conflict holds",() => {
300: assert.equal(r.status,"held");
303: test("ability suppression holds",() => {
309: assert.equal(r.status,"held");
312: test("invalid event order rejected",() => {
321: test("config HP synchronization",() => {
332: assert.equal(o.state.own.config.curHP,81);
335: test("input immutability",() => {
354: test("diagnostic authorization boundaries",() => {
359: assert.equal(r.diagnosticOnly,true);
360: assert.equal(r.executionAuthorized,false);
361: assert.equal(r.formalEvidenceAuthorized,false);
362: assert.equal(r.productionSelectionAuthorized,false);
363: assert.equal(r.battleResultCalculated,false);
364: assert.equal(r.residualCalculated,false);
367: assert.equal(passed,27);
408: assert.equal(
423: assert.equal(
432: assert.equal(
470: console.log("\n=== STATUS EVENT SUMMARY ===");
472: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_residual_update_integration_test.js

- SHA256: 992920AD68C342F48C22E6C0DED039CB8955AA126E296845190579A0940FDF20
- Source lines: 531
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_update_integration
- node:assert/strict

Coverage and acceptance anchors:

~~~text
99: function test(name,fn) {
124: assert.equal(
136: test("neutral integration",()=>{
139: assert.equal(result.outcomes.length,1);
140: assert.equal(result.expectedOwnHP,100);
141: assert.equal(result.expectedEnemyHP,100);
155: test("complete residual schedule",()=>{
158: assert.equal(
164: test("burn damage",()=>{
169: assert.equal(result.expectedOwnHP,81);
172: test("leftovers before burn",()=>{
180: assert.equal(result.expectedOwnHP,90);
183: test("sand damage",()=>{
190: assert.equal(result.expectedOwnHP,91);
191: assert.equal(result.expectedEnemyHP,91);
194: test("berry after burn",()=>{
203: assert.equal(result.expectedOwnHP,109);
204: assert.equal(
209: test("flavor berry branches after burn",()=>{
219: assert.equal(result.outcomes.length,4);
222: assert.equal(branch.probability,0.25);
223: assert.equal(branch.state.own.currentHP,90);
224: assert.equal(branch.state.own.confused,true);
228: test("Starf after poison",()=>{
237: assert.equal(result.outcomes.length,5);
240: assert.equal(branch.probability,0.2);
241: assert.equal(branch.state.own.currentHP,31);
242: assert.equal(branch.state.own.item,"");
246: test("pre-residual speed evidence change held",()=>{
254: assert.equal(result.status,"held");
256: assert.equal(
262: test("pre-residual item change held conservatively",()=>{
270: assert.equal(result.status,"held");
273: test("embargo expiration requires reconfirmation",()=>{
288: assert.equal(result.status,"held");
290: assert.equal(
296: test("ongoing embargo preserves item",()=>{
311: assert.equal(
316: assert.equal(
323: test("orb status change held conservatively",()=>{
328: assert.equal(result.status,"held");
331: test("lethal burn prevents berry",()=>{
341: assert.equal(result.lossChance,1);
345: assert.equal(branch.state.own.currentHP,0);
346: assert.equal(
356: test("replacement required",()=>{
366: assert.equal(result.ongoingChance,1);
368: assert.equal(
374: test("initial terminal skips all phases",()=>{
382: assert.equal(result.lossChance,1);
388: test("unknown bench held",()=>{
398: assert.equal(result.status,"held");
401: test("atomic weather draw",()=>{
412: assert.equal(result.drawChance,1);
415: test("unconfirmed boundaries held",()=>{
416: assert.equal(
424: test("unconfirmed coverage held",()=>{
425: assert.equal(
433: test("global branch budget",()=>{
440: assert.equal(result.status,"held");
443: test("unknown projection held",()=>{
444: assert.equal(
452: test("unknown residual order held",()=>{
453: assert.equal(
461: test("equal speed update branches",()=>{
469: assert.equal(result.outcomes.length,4);
472: assert.equal(branch.probability,0.25);
476: test("unrelated state preserved",()=>{
489: test("diagnostic authorization boundaries",()=>{
492: assert.equal(result.diagnosticOnly,true);
505: assert.equal(result[key],false);
509: assert.equal(core,26);
529: console.log("Deterministic checks: 100/100 PASS");
~~~

#### tests/gen4_residual_update_projection_test.js

- SHA256: 1B9168A0131186CF8701A01475978AF4182A2F001D0505C7E100F9CCD088C6A7
- Source lines: 623
- Interim suite result: PASS

Dependencies:
- ../src/gen4_berry_consumption
- ../src/gen4_residual_embargo_event
- ../src/gen4_residual_update_projection
- node:assert/strict

Coverage and acceptance anchors:

~~~text
57: function test(name,fn) {
71: assert.equal(
88: assert.equal(
118: assert.equal(
129: test("exact projection keys",()=>{
130: assert.equal(STATE_KEYS.length,17);
138: test("unchanged round trip",()=>{
147: test("recovery berry",()=>{
151: assert.equal(branches.length,1);
152: assert.equal(branches[0].pokemon.currentHP,98);
153: assert.equal(branches[0].pokemon.item,"");
156: test("config synchronization",()=>{
169: assert.equal(next.config.curHP,98);
170: assert.equal(next.config.item,"");
171: assert.equal(next.config.customValue,123);
174: test("unrelated fields preserved",()=>{
197: assert.equal(next.memberId,p.memberId);
198: assert.equal(next.species,p.species);
199: assert.equal(next.activeTurns,p.activeTurns);
202: test("toxic cure",()=>{
211: assert.equal(next.status,"");
212: assert.equal(next.toxicCounter,0);
213: assert.equal(next.item,"");
216: test("sleep cure",()=>{
225: assert.equal(next.status,"");
226: assert.equal(next.sleepState,null);
229: test("confusion cure",()=>{
241: assert.equal(next.confused,false);
242: assert.equal(next.confusionState,null);
243: assert.equal(
249: test("Lum dual cure",()=>{
263: assert.equal(next.status,"");
264: assert.equal(next.toxicCounter,0);
265: assert.equal(next.confused,false);
268: test("new flavor berry confusion",()=>{
274: assert.equal(branches.length,4);
284: assert.equal(branch.probability,0.25);
285: assert.equal(branch.pokemon.confused,true);
286: assert.equal(
293: test("fixed stat berry",()=>{
299: assert.equal(next.boosts.atk,1);
300: assert.equal(next.item,"");
303: test("Starf branching",()=>{
309: assert.equal(branches.length,5);
312: assert.equal(branch.probability,0.2);
314: assert.equal(
322: test("Lansat focus energy",()=>{
328: assert.equal(next.focusEnergy,true);
329: assert.equal(
335: test("active embargo",()=>{
345: assert.equal(next.item,"sitrusberry");
346: assert.equal(next.currentHP,60);
349: test("embargo expiration enables berry",()=>{
371: assert.equal(result.status,"evaluated");
375: assert.equal(after.embargo,false);
379: assert.equal(next.item,"");
380: assert.equal(next.currentHP,98);
383: test("independent item suppression",()=>{
388: assert.equal(next.item,"sitrusberry");
389: assert.equal(next.currentHP,60);
392: test("suppressed Klutz",()=>{
401: assert.equal(next.item,"");
402: assert.equal(next.currentHP,98);
403: assert.equal(next.ability,"Klutz");
404: assert.equal(next.abilitySuppressed,true);
407: test("missing required fields",()=>{
412: assert.equal(
420: test("unknown flags",()=>{
430: assert.equal(
440: test("config conflict",()=>{
448: assert.equal(
457: test("volatile conflicts",()=>{
464: assert.equal(
475: test("unknown embargo duration",()=>{
483: assert.equal(
493: test("confusion counter conflict",()=>{
494: assert.equal(
506: test("immutable fields protected",()=>{
522: assert.equal(
529: test("fainted cannot recover",()=>{
538: assert.equal(
544: test("fainted unchanged preserved",()=>{
556: test("invalid item replacement",()=>{
561: assert.equal(
567: test("invalid status application",()=>{
572: assert.equal(
578: test("authorization boundaries",()=>{
591: assert.equal(result[key],false);
594: assert.equal(result.diagnosticOnly,true);
597: assert.equal(core,29);
599: let deterministic = 0;
615: deterministic++;
621: console.log("Deterministic checks: "+deterministic+"/300 PASS");
~~~

#### tests/gen4_residual_weather_event_test.js

- SHA256: 8197677E857913C51104D0B04A0CC4549C33E16BA38E9E15364DCDF8D7D3E7AD
- Source lines: 485
- Interim suite result: PASS

Dependencies:
- ../src/gen4_residual_scheduler
- ../src/gen4_residual_status_event
- ../src/gen4_residual_weather_event
- node:assert/strict

Coverage and acceptance anchors:

~~~text
69: function test(name,fn) {
76: assert.equal(result.status,"evaluated");
77: assert.equal(result.probabilitySum,1);
83: assert.equal(result.expectedOwnHP,own);
84: assert.equal(result.expectedEnemyHP,enemy);
87: test("no weather",() => {
91: test("sandstorm damages both",() => {
95: test("rock type immunity",() => {
102: test("ground type immunity",() => {
109: test("steel type immunity",() => {
116: test("sand veil immunity",() => {
123: test("hail damages both",() => {
127: test("ice type immunity",() => {
134: test("snow cloak immunity",() => {
142: test("ice body recovery",() => {
149: test("rain dish recovery",() => {
156: test("dry skin rain recovery",() => {
163: test("dry skin sunlight damage",() => {
170: test("solar power sunlight damage",() => {
177: test("magic guard sandstorm immunity",() => {
184: test("magic guard hail immunity",() => {
191: test("cloud nine suppresses both sides",() => {
198: test("air lock suppresses both sides",() => {
205: test("fainted cloud nine does not suppress",() => {
215: test("explicit weather suppression",() => {
221: test("hydration clears status before burn",() => {
232: assert.equal(r.expectedOwnHP,100);
233: assert.equal(o.state.own.status,"");
234: assert.equal(o.state.own.toxicCounter,0);
237: test("hydration clears toxic counter",() => {
247: assert.equal(o.state.own.status,"");
248: assert.equal(o.state.own.toxicCounter,0);
251: test("weather does not apply held item",() => {
257: test("weather does not apply status damage",() => {
263: test("weather followed by status",() => {
271: test("weather does not activate orb",() => {
278: assert.equal(o.state.own.status,"");
279: assert.equal(o.state.own.item,"toxicorb");
282: test("atomic double final faint",() => {
290: assert.equal(r.drawChance,1);
293: test("atomic double faint with reserves",() => {
305: assert.equal(r.ongoingChance,1);
313: test("atomic double faint own reserve only",() => {
323: assert.equal(r.winChance,1);
326: test("terminal weather prevents later burn",() => {
337: assert.equal(r.lossChance,1);
338: assert.equal(r.expectedEnemyHP,91);
339: assert.equal(o.events.length,1);
342: test("weather recovery capped at max HP",() => {
350: test("unknown weather holds",() => {
351: assert.equal(
357: test("unknown ability holds",() => {
358: assert.equal(
364: test("ability suppression holds",() => {
365: assert.equal(
373: test("weather expiration holds",() => {
374: assert.equal(
382: test("unknown suppression holds",() => {
383: assert.equal(
391: test("special berry interaction holds",() => {
392: assert.equal(
400: test("heal block interaction holds",() => {
401: assert.equal(
410: test("invalid effective types hold",() => {
411: assert.equal(
419: test("config HP synchronization",() => {
429: assert.equal(o.state.own.config.curHP,91);
432: test("input immutability",() => {
449: test("diagnostic authorization boundaries",() => {
454: assert.equal(r.diagnosticOnly,true);
455: assert.equal(r.executionAuthorized,false);
456: assert.equal(r.formalEvidenceAuthorized,false);
457: assert.equal(r.productionSelectionAuthorized,false);
458: assert.equal(r.battleResultCalculated,false);
459: assert.equal(r.residualCalculated,false);
462: assert.equal(passed,42);
481: console.log("\n=== WEATHER EVENT SUMMARY ===");
483: console.log("Deterministic checks: 300/300 PASS");
~~~

#### tests/gen4_self_faint_terminal_test.js

- SHA256: 7AD4B58DEEDF0A51254FB55DE12610AC936011B83BD56F0E7EECDD396F27FDB4
- Source lines: 412
- Interim suite result: PASS

Dependencies:
- ../src/gen4_self_faint_attack_turn
- ../src/gen4_self_faint_terminal
- node:assert/strict

Coverage and acceptance anchors:

~~~text
16: function test(name,fn) {
63: test(`Double faint matrix ${a}/${b}`,()=>{
69: assert.equal(
74: assert.equal(r.ownRemaining,a);
75: assert.equal(r.enemyRemaining,b);
77: assert.equal(
82: assert.equal(
87: assert.equal(
95: test("Own final faint",()=>{
98: assert.equal(r.classification,"loss");
99: assert.equal(r.residualRequired,false);
100: assert.equal(r.enemyHP,50);
103: test("Enemy final faint",()=>{
106: assert.equal(r.classification,"win");
107: assert.equal(r.residualRequired,false);
110: test("Own replacement pending",()=>{
116: assert.equal(r.classification,"ongoing");
117: assert.equal(r.ownReplacementRequired,true);
118: assert.equal(r.enemyReplacementRequired,false);
119: assert.equal(r.residualRequired,true);
120: assert.equal(r.replacementExecuted,false);
122: assert.equal(
128: test("Enemy replacement pending",()=>{
134: assert.equal(r.ownReplacementRequired,false);
135: assert.equal(r.enemyReplacementRequired,true);
138: test("Both active Pokemon survive",()=>{
144: assert.equal(r.classification,"ongoing");
145: assert.equal(r.ownRemaining,1);
146: assert.equal(r.enemyRemaining,1);
147: assert.equal(r.ownReplacementRequired,false);
148: assert.equal(r.enemyReplacementRequired,false);
151: test("No replacement after battle ends",()=>{
154: assert.equal(r.classification,"win");
155: assert.equal(r.ownReplacementRequired,false);
156: assert.equal(r.enemyReplacementRequired,false);
159: test("Unknown own reserve count",()=>{
162: assert.equal(r.status,"held");
163: assert.equal(r.classification,"unknown");
164: assert.equal(r.residualRequired,null);
167: test("Unknown enemy reserve count",()=>{
168: assert.equal(
174: test("Unverified Battle Revolution double final",()=>{
179: assert.equal(r.status,"held");
180: assert.equal(r.ownRemaining,0);
181: assert.equal(r.enemyRemaining,0);
182: assert.equal(r.battleResultCalculated,false);
185: test("Provisional non-double-final result",()=>{
191: assert.equal(r.classification,"win");
192: assert.equal(r.battleResultCalculated,false);
194: assert.equal(
200: test("Invalid reserve counts rejected",()=>{
207: test("Invalid HP rejected",()=>{
214: test("Explicit rule required",()=>{
220: test("Unsupported terminal field rejected",()=>{
224: test("Probability aggregation",()=>{
232: assert.equal(r.status,"evaluated");
233: assert.equal(r.probabilities.win,0.2);
234: assert.equal(r.probabilities.loss,0.3);
235: assert.equal(r.probabilities.draw,0.1);
236: assert.equal(r.probabilities.ongoing,0.4);
237: assert.equal(r.probabilities.unknown,0);
238: assert.equal(r.battleResultCalculated,false);
241: test("Unknown probability preserved",()=>{
249: assert.equal(r.status,"held");
250: assert.equal(r.probabilities.win,0.75);
251: assert.equal(r.probabilities.unknown,0.25);
252: assert.equal(r.probabilities.draw,0);
253: assert.equal(r.score,null);
256: test("Unresolved exchange propagated",()=>{
261: assert.equal(r.status,"held");
262: assert.equal(r.probabilities,null);
265: test("Invalid probabilities rejected",()=>{
275: test("Authorization guard",()=>{
287: test("Input immutability and branch preservation",()=>{
318: assert.equal(r.outcomes[0].enemyItem,"");
325: test("Existing B-3 exchange core integration",()=>{
356: assert.equal(e.status,"evaluated");
364: assert.equal(r.status,"evaluated");
365: assert.equal(r.probabilities.win,1);
366: assert.equal(r.battleResultCalculated,true);
369: test("Diagnostic safety flags",()=>{
374: assert.equal(r.diagnosticOnly,true);
375: assert.equal(r.executionAuthorized,false);
376: assert.equal(r.formalEvidenceAuthorized,false);
377: assert.equal(r.productionSelectionAuthorized,false);
378: assert.equal(r.residualCalculated,false);
379: assert.equal(r.turnOutcomeCalculated,false);
380: assert.equal(r.replacementExecuted,false);
381: assert.equal(r.score,null);
384: test("Deterministic repetitions",()=>{
402: "Deterministic repetitions: 1000/1000 PASS"
406: console.log("\n=== TERMINAL TEST SUMMARY ===");
409: assert.equal(passed,32);
~~~


### Development file manifest

~~~text
src/gen4_berry_consumption.js | F40DEFB1DDF4E472E4E365FA8A5749C30F4E57DBDE8D3782EAB0066FA888B462
src/gen4_berry_effect.js | 00A851D10AAFEA819468EC4D135C21AFC0C4B8872482930F9AC04A8D075F594A
src/gen4_berry_eligibility.js | 001CDB86D804FB4804BF3D631E0CF7E443F434B417DB140CCB1BEDB59F304EF5
src/gen4_berry_stat_effect.js | 73F3710F1D2D33113B6FBF9266BC55470D7D42FA56A5A73B0CE85D76006430AF
src/gen4_berry_status_effect.js | 3AF0EC4DC73ED6A3DE901A3A0D338E1A3C4FD82563CA6081307D27D25203D797
src/gen4_berry_update_boundary.js | 1B3CC4AD8E2D5BF261CEA1673F3EE41008BA36309CB76B4C44AB47344EB8E5E7
src/gen4_binding_lifecycle.js | B743AD8A9846F92785F1814B1A722F46061C052316B6F68B814AB6A887401BEC
src/gen4_binding_state.js | 6A8E40D434C59632BD1E104CAC5DE45EB08B43C7EEDC64B8E859BF6CD33542B3
src/gen4_confusion_lifecycle.js | 3F21F4F2A54AF4BCD394EC2C0FE4E6E59DA205014305A5EEF8BD802FCE71AC28
src/gen4_residual_binding_event.js | E0077F5DC4CA575BEEE2D9183471FCD66BCEB402A91744F5D11BEAC27ECE6A88
src/gen4_residual_effective_ability.js | 9F8505FA2B727741042654F500C81D9F880A491B5C70D8A2E3918A7105074917
src/gen4_residual_embargo_event.js | D027FD64D511999EEA10FB47E48DA9AA0194308FD876C843BF8851F7A5DE4F09
src/gen4_residual_handler_order.js | 7ECB185563C73669D11C07E37524288F57A47604EE763E7506AE8C3AA2F773B1
src/gen4_residual_item_event.js | 0AE3B8E625A618FDA53382C8EBDD8723A11AF12A630F52F348506D147E564A64
src/gen4_residual_orb_event.js | B4B4E8A26BD9CC612C200449FDFFCEC9A1A0816B3013DD17A34D248D3E4B0E7D
src/gen4_residual_ordered_schedule.js | B3A9575B0E66E8CD82EE0425F58F34B737C91A236E0DB8297D16C071879B3A89
src/gen4_residual_recovery_event.js | A9C000283D604CB87698AC13CE78A41304CC1AD5F0DA0EE8245D5BF8E83981F1
src/gen4_residual_scheduler.js | FD0D2BAB530603BBDDBEE964424DEF9E9F5F972486F26B68F7928996CF0C18E3
src/gen4_residual_status_event.js | 99A1F917404F62F2B52EF663889386F98D777977D91CCF5FCCB7EB7589AEC63D
src/gen4_residual_update_integration.js | 5279BD1E08912932E239B840798DFC326364A9825BEFA4DDE1BBFF64DB0E2072
src/gen4_residual_update_projection.js | 29CEA955EA78022EE30C056F533A4C15296AA17586C3A319E5946323443E8F85
src/gen4_residual_weather_event.js | BC697AF6497B9E5FCA74A08AD3173ED7EAAAF01B84CB4DFF8F0D4062A74DB2EE
src/gen4_self_faint_terminal.js | 076842628DD75B9026A176A9E71A3EF4D48FBAFAC23E440121EB17940DA3F0B5
tests/gen4_berry_confusion_integration_reference_test.js | 941C8F1784CF884FA360CD536F1059BA99B4C524E8A91AFF24ECAA939052E76D
tests/gen4_berry_confusion_integration_test.js | 819B8294B6635D8629E7E5285E6F726C585498030B555E4897D9FF710F43D215
tests/gen4_berry_consumption_reference_test.js | 8B743FB176A5F97B550F788B783172A0455A0D332D627A95F7BF5E8C23CB597C
tests/gen4_berry_consumption_test.js | 13B909F6D7F129FE927A0AB708113F51D82F86944331479BB1386738D7F3C614
tests/gen4_berry_effect_test.js | B360470A7C24AF4213AF7E3371DD00937B5D92DE973C8FDBE9722684E4AF2508
tests/gen4_berry_eligibility_reference_test.js | 563156C5CFADBA3F5A74FCAACCB429386C7E10E62FF40237C44EC45E68A6167A
tests/gen4_berry_eligibility_test.js | A94505EEF21DEEA85457A4F2C12E1520AA4C14B3EA7B6A53D2818E6809202C79
tests/gen4_berry_recovery_reference_test.js | DFBAB6ECED36948DB28D76E0DF2A07C64FA28899F917E6D4CEAAD24601621B6B
tests/gen4_berry_stat_effect_test.js | 2576DB826598A93F9EAAAFB8291DBC78867C9C3844D4F567657B75E7B5E7375B
tests/gen4_berry_stat_reference_test.js | D635A41AF03C9C7BE13D0172B85F7E01ABA04229DD80FE6D5439D68689AD21DB
tests/gen4_berry_status_effect_test.js | F4CE20B03C3BFF1BE2CDB97CB6298BD2FD02E8F775B7B302D092821A972D2A48
tests/gen4_berry_status_reference_test.js | B558A580E92D9FA68FB530B8E4702961761D3151C1503152D91F86121F097295
tests/gen4_berry_update_boundary_test.js | AEA00FBB756FDC43C9E87DA49E42A4546B4DACCD004128F1F3FD1ECCAABD7577
tests/gen4_binding_complex_reference_test.js | 6ED02B3C4F469FFA9FBF1908D13FC542A76A813A0561964EFFFE72B441D2C9C1
tests/gen4_binding_complex_residual_test.js | 5F66505D9D221EA61D44B3C85D747C642A198337D44A700537DD55531AF84BB5
tests/gen4_binding_direct_lifecycle_reference_test.js | EDF764257A85E0C3724B9E9E78EFEDE1F5A5C6B3BB6D02E94E17CE3044160433
tests/gen4_binding_lifecycle_reference_test.js | FCD4D926CEF7F1BA3525E849D8F0254168E03451DC62E56701D3A46D05A40898
tests/gen4_binding_lifecycle_test.js | EAE15B8CDA5BDBCC542BD68C584D61DFDDC8F523D35F24FA4C74AB0CE450B859
tests/gen4_binding_mechanics_reference_test.js | FD49AC07E25517C9DF30D5A98CEB4482E542067E94B4760F20423248F68ECBD3
tests/gen4_binding_reapplication_reference_test.js | EBF038864EF31111AE2C774A2AFC6EF152792E24C34C3B7D862FA6492B2F1705
tests/gen4_binding_state_test.js | 55ADF432A4403511054A04ADA3C64A73BCEA9E74F86C8FE384366CE5439B0F96
tests/gen4_confusion_lifecycle_reference_test.js | 777C28701B080B2106FE5531D19A63F41510CA3EF8024E88B31EC6C10D5FA9EF
tests/gen4_confusion_lifecycle_test.js | 7D3B4E023A7B46D4FFB87584D668548E24876F75EA3CAC430985AD064152734E
tests/gen4_residual_ability_suppression_test.js | B921D4E495378A042645C7C99AF9C88EA2257124AE5F575F2A77E198F2BE5427
tests/gen4_residual_berry_compatibility_test.js | 489C17B94CEEC6AEAD2814C793D8EB0A24E0ECD9C53066F309410AC047299AA6
tests/gen4_residual_binding_event_test.js | 0F6FA611F345B1DBE69264304B3213CC256A70EFD27787FA23E2E8398174EAD9
tests/gen4_residual_embargo_event_test.js | 81BE7F9B5F7D358A0BB072A89009F7EF10BFA1807327912EA5E2D1F5D10BC038
tests/gen4_residual_embargo_reference_test.js | DFA74E822D5249F634BF3244AAAB575A20015A04410AF73CFD53C87DFC6C2416
tests/gen4_residual_handler_order_test.js | 8016DF43DB56342400381025DCEB28C9E5C880D173F2CE6D17978157FF04F0EF
tests/gen4_residual_item_event_test.js | 68F272512C087984EA2CDDE954E7925128597234F03418582796D54A88A663FA
tests/gen4_residual_orb_event_test.js | A6AC8CB4D744E43A9E332BFDD567E1BAB44BEBDAED696EF7C14A093AA2A25F07
tests/gen4_residual_ordered_schedule_reference_test.js | 3982ACE6B461088ABD8F2E2305231FE7ABCA823696C57EE8D37D2AFBDCCE02B1
tests/gen4_residual_ordered_schedule_test.js | BF6A4BE1B4459992E6579B8AC10A543EED5B83C2CF42BFAF417EB42D4AEF6B6A
tests/gen4_residual_recovery_event_test.js | F84541D94D6D19A06B60CCB7619AB608014349620FBC8AAFEB1F18C042F7C917
tests/gen4_residual_recovery_reference_test.js | 0E48DDF0A3A4A545FA73C5610BDE3675E672FC772B77FF39A4FDEBF95AC98207
tests/gen4_residual_scheduler_test.js | 5924C659B30BD487252E251138CC1380FD7E34D02A66FB348C17EB9CFF0DD6C1
tests/gen4_residual_status_event_test.js | CBB1FDFC289492BB8D6FC94FBF51B9B38F8866DF50D16C5FFF48077BDFB4EE36
tests/gen4_residual_update_integration_test.js | 992920AD68C342F48C22E6C0DED039CB8955AA126E296845190579A0940FDF20
tests/gen4_residual_update_projection_test.js | 1B9168A0131186CF8701A01475978AF4182A2F001D0505C7E100F9CCD088C6A7
tests/gen4_residual_weather_event_test.js | 8197677E857913C51104D0B04A0CC4549C33E16BA38E9E15364DCDF8D7D3E7AD
tests/gen4_self_faint_terminal_test.js | 7AD4B58DEEDF0A51254FB55DE12610AC936011B83BD56F0E7EECDD396F27FDB4
~~~

### Preserved knowledge manifest

~~~text
pokemon_knowledge/probes/gen4_interaction_probe.js | BE359D2261EAE1B2840AE89E79A4D576BDBD82BE7DCB069EDE90ECAEC6B205D9
pokemon_knowledge/probes/gen4_residual_order_probe.js | 7CB7F561A1C686AAF430D5B83D10A5362F667919560A8C03857D33DAFB5E42B3
pokemon_knowledge/probes/gen4_runtime_probe.js | 7A3260393E4A20A85530545D601047C4BCB0A55A2A38B6F925E1CE9D30376BF2
pokemon_knowledge/reports/regeneration_comparison.json | 0BEBA0B473946630DFE6498BB36B950499C1E282F8DCA2A82B1E2D919554C47D
pokemon_knowledge/tools/generators/01_inventory.js | 86A531F248BF8239A2DFD09F64D9930ED377A2996405116401E34844755EB0E4
pokemon_knowledge/tools/generators/02_structure.py | CC60F7B9C09EC50AA996790B4026BBF17E13F56F0053B1A5948D943AB5117F76
pokemon_knowledge/tools/generators/03_active_effects.py | 2796A433D844B0B4D7BED6A1F3A112AF6FD552010E3E66789C312B0F45AC8198
pokemon_knowledge/tools/generators/04_engine_index.py | CF8B47E8634DC7BAD34737F4911EC1BD6E2465C1DCB3DA4523A344521889BF19
pokemon_knowledge/tools/generators/05_effective_mechanics.py | 85A1F96D39AE5E31702F9A8C12C4658094AFF4281CFE96AFBDA73FF1425908A8
pokemon_knowledge/tools/generators/06_coverage.py | FED575E2BB3BA455D01F79BB65812340641770B98AF6DEBA7A7606CB60AC2314
pokemon_knowledge/tools/generators/07_event_order.py | 9C1C0AFAC4C6A5DF124C8F0475683ED0A7C6CC17A23834C1CB2D36ADEC8E0E45
pokemon_knowledge/tools/generators/08_ai_audit.py | 927133D7D07F671F5EEFACB9B70BB5342CA33125AD0E8C62D776D89F89AE768F
pokemon_knowledge/tools/generators/09_ai_dependencies.py | 2F1799C1F2A163AA5EC136291BE25B655631FD599AE479235A4777402827A536
pokemon_knowledge/tools/generators/manifest.json | 576C5B7A3A6FC34E44E6F675FA673B60C654C71F61FB5AF1856A9CBE9D534A9A
pokemon_knowledge/tools/generators/structure_repair_history.ps1.txt | ABC3C5836013EEFFA2C31B0E880442C1ED2A73CE71F543447C45E28A5DA034CD
pokemon_knowledge/tools/history/BI-003E-1_47.ps1.txt | 278F52D9912AFBE17615F87B7A573DFC0C1B80A9769F6686D570CD6651AEA756
pokemon_knowledge/tools/history/BI-003E-2_50.ps1.txt | 97C382BF6E36AEB610E3B243E90D8E01C6B23F86C01D61CEE46CED3238BBD887
pokemon_knowledge/tools/history/BI-003E-3A_51.ps1.txt | 7FBA367249FBDB6A56DA275613DC770712A6B6F2A8A4D483655665B04CA5BCCA
pokemon_knowledge/tools/history/BI-003E-3B-1_55.ps1.txt | 7DAC139799C8474EB2AACCDD739DB3A2D2CB252E5B738B43D0664A68FB97F69C
pokemon_knowledge/tools/history/BI-003E-3B-2_56.ps1.txt | 16E0944AA13DF6151455E3591D229B81C99823A526A066DACAC559F139DBE6B7
pokemon_knowledge/tools/history/BI-003E-3B-3_57.ps1.txt | 2615AF7DFC8124CC45639202B03B3A710D2F874305D24FDB5E6F51B153AA7254
pokemon_knowledge/tools/history/BI-003E-3C-1_59.ps1.txt | 11A260F2E06BCE36788076FFEA35652ABE84524F8553C65552BCF3072079895F
pokemon_knowledge/tools/history/BI-003E-3C-2_60.ps1.txt | E739E530947CD1A9C8B7AD862A28A2B0922BA85EA4A3D5629F013C8C10A51D51
pokemon_knowledge/tools/history/BI-003E-3C-3_61.ps1.txt | DFB2AB3E36940AD3005509B6A5AD9BCDEEDC44558B48DD7EAFA33022C3FB7657
pokemon_knowledge/tools/history/BI-003E-3D_63.ps1.txt | FEC0C991A5DEF7597A12A3F061CA64B04053D392AC3A710C4FB06EC5DF487768
pokemon_knowledge/tools/history/BI-003E-4A_64.ps1.txt | E51632D15B1FC65A079A1E034E179C5ED04F7012896D8729A742046D75E33EEF
pokemon_knowledge/tools/history/BI-003E-4B_65.ps1.txt | F046AC456DFB98786C911DE0256145288AC8787E850073877817FCE50C9423F9
pokemon_knowledge/tools/history/BI-003E-6A_67.ps1.txt | 36AF078D5D93B855E11988CDFD9106F31B6F61B5DE61B767827CFDFF828C912C
pokemon_knowledge/tools/history/BI-003E-6B_68.ps1.txt | 0A1D506F7DDAD65616486136A929B7FFF5E975B1160655FCE516A1C2A040BCBC
pokemon_knowledge/tools/history/manifest.json | E48D3F3A92B0000A1DEA3441CB62DF1383379182BABA7446EF519BB1EC10F25C
~~~

---

## C-4-D-7-CHECKPOINT-20261206

### Checkpoint identity

- Project: Project U.I. Pokemon
- Branch: develop
- Parent checkpoint: b0bc5e18f127dab2774950ddc14985378f9c68c4
- Scope: BI010-3-E-4-B-4 / C-4-D residual ability processing.
- Development and coverage audit: COMPLETE.
- Repository save: requires subsequent commit and remote verification.
- Overall B-4 completion: NOT CLAIMED.
- Production integration: NOT AUTHORIZED.

### Development objectives

Implement Generation IV residual ability processing as independent
diagnostic modules, while reusing the existing residual scheduler,
effective ability resolver, handler ordering and probability machinery.

Supported newly implemented residual abilities:

- Shed Skin (shedskin).
- Speed Boost (speedboost).
- Bad Dreams (baddreams).

Existing weather, status, held-item, recovery, binding, orb,
berry and replacement-related modules remain separate.

No existing production source was replaced or modified.

### Development history

#### C-4-D-1: Existing implementation inventory

- Target abilities: 3/3 identified.
- Reuse candidates: 8/8 identified.
- Integration inventory: 14 entries.
- Reference callbacks: 3/3 identified.
- New-file collisions: 0.

#### C-4-D-2: Showdown reference investigation

Natural residual ability reference:

- 47 scenarios.
- 1632/1632 reference comparisons passed.
- Shed Skin, Speed Boost and Bad Dreams covered.
- Both active-side orientations included where applicable.

Initial reference failures were corrected in the reference setup,
not by weakening the implementation.

Corrections included:

- Avoid poison-immune species when constructing poisoned states.
- Detect the actual Shed Skin activation and cure evidence.
- Account for replacement requests after weather-induced fainting.

Runtime handler order reference:

- 12 scenarios.
- 1536/1536 reference comparisons passed.
- Normal order, Trick Room, faster, slower and equal-speed cases.
- Observed Shed Skin cures: 511.
- Damage before cure: 172.
- Cure preventing damage: 339.

Handler ordering follows the investigated Showdown comparator:

1. Order ascending.
2. Priority descending.
3. Signed speed descending.
4. SubOrder ascending.
5. EffectOrder ascending.
6. Complete ties resolved through random ordering.

Speed evidence is a snapshot used for handler ordering.
Speed Boost does not retroactively reorder an already collected
residual handler sequence.

These findings are Showdown reference findings, not independent
cartridge or Battle Revolution certification.

#### C-4-D-3: Existing interface reuse

Reused modules:

- src/gen4_residual_effective_ability.js
- src/gen4_residual_scheduler.js
- Existing handler-order evaluator.
- Existing ordered residual schedule evaluator.

The public scheduler entry point is:

    evaluateHandlerOrderedResidualSchedule(input, resolveEvent)

The handler-ordered entry point must be used when actual handler
ordering differs from legacy order/subOrder sorting.

Legacy residual schedule interfaces remain unchanged.

#### C-4-D-4: Residual ability event implementation

New source:

    src/gen4_residual_ability_event.js

Public interfaces:

    createAbilityResidualEvents()
    resolveAbilityResidualEvent({event,state})

Event inventory:

| Event ID | Order | SubOrder | Mode |
|---|---:|---:|---|
| shed_skin_residual_own | 10 | 3 | individual |
| shed_skin_residual_enemy | 10 | 3 | individual |
| speed_boost_residual_own | 10 | 3 | individual |
| speed_boost_residual_enemy | 10 | 3 | individual |
| bad_dreams_residual_own | 10 | 10 | individual |
| bad_dreams_residual_enemy | 10 | 10 | individual |

The event side identifies the ability owner.
Bad Dreams applies its effect to the opposite active member.

State requirements:

- State contains own, enemy and field.
- HP values must be valid integers within supported bounds.
- Maximum HP must be within 1..714.
- Fainted flags, when supplied, must agree with HP.
- Effective ability is resolved through the existing helper.
- Unknown or conflicting required evidence causes a held result.
- Input objects are not modified.
- Outcome states are independently cloned.

Shed Skin:

- Requires an effective Shed Skin ability.
- A fainted or explicitly inactive owner does not activate.
- Supported major status IDs: brn, psn, tox, par, slp, frz.
- An owner without a major status does not activate.
- Cure probability: 0.33.
- Retention probability: 0.67.
- The Showdown probability is 33/100, not exactly one third.
- Cure clears major status, toxic counter and sleep state.
- Existing configuration mirrors are updated where supported.
- Confusion and held item are preserved.
- No berry consumption is implied by the ability event.

Speed Boost:

- Requires an effective Speed Boost ability.
- Requires valid activeTurns evidence.
- activeTurns equal to zero prevents activation.
- Speed stage must be a valid integer from -6 to +6.
- Increase speed stage by one.
- Cap the stage at +6.
- Preserve unrelated stat stages.
- Validate and update supported configuration mirrors.
- External boost modifiers are not comprehensively integrated.

Bad Dreams:

- Requires an effective Bad Dreams ability.
- Targets the opposite living active member.
- Requires confirmed sleep status.
- A non-sleeping or fainted target receives no damage.
- Effective Magic Guard prevents indirect damage.
- Damage uses max(1,floor(baseMaxHP/8)).
- Damage is clamped to the target's remaining HP.
- HP, fainted flag and supported HP mirrors are updated.
- Unknown target ability or required HP evidence is held.
- Complete target lifecycle validation remains outside this adapter.

Resolver contract:

- Evaluated result contains outcome states, probabilities and reasons.
- Held result is used when required evidence is unavailable.
- The event resolver does not authorize battle execution.
- Terminal classification is delegated to the residual scheduler.

#### C-4-D-5: Persistent unit and reference tests

New tests:

    tests/gen4_residual_ability_event_test.js
    tests/gen4_residual_effective_ability_test.js
    tests/gen4_residual_ability_reference_test.js

Effective ability helper verification:

- 35/35 core assertions.
- 108 suppression combinations.
- 300 deterministic repetitions.

Persistent ability reference:

- 1072/1072 comparisons passed.
- Shed Skin: 224 comparisons.
- Speed Boost: 624 comparisons.
- Bad Dreams: 224 comparisons.
- Controlled random checks included in the reference inventory.
- Two persistent executions passed.

Reference tests use Generation IV Showdown callbacks.
Controlled random outcomes are used to verify probability branches.

No unsupported reference result is silently converted into a pass.

#### C-4-D-6-A: Ability schedule integration

New source:

    src/gen4_residual_ability_schedule.js

Public interfaces:

    collectAbilityResidualEvents(state)
    evaluateAbilityResidualSchedule(input, resolveBaseEvent)

Collection rules:

- Inspect both active members.
- Omit fainted members.
- Require valid active-member evidence for living members.
- Resolve effective ability using the existing helper.
- Suppressed abilities do not register handlers.
- Unknown effective ability evidence causes a held result.
- Register only supported abilities currently present.

Schedule input:

- state
- ownBench
- enemyBench
- baseEvents
- abilityMetadata
- speeds
- trickRoom
- speedEvidenceConfirmed
- handlerMetadataConfirmed
- coverageConfirmed
- maxBranches

Base events contain event, priority and effectOrder.
Ability metadata is keyed by registered ability event ID.

Required evidence:

- speedEvidenceConfirmed must be true.
- handlerMetadataConfirmed must be true.
- coverageConfirmed must be true.
- Metadata must exist for every selected ability event.
- Unexpected ability metadata is rejected.
- Duplicate or reserved event IDs are rejected.

Execution:

1. Collect supported ability events.
2. Validate caller-supplied base events and metadata.
3. Combine base and ability handlers.
4. Delegate ordering and probability branching to the existing
   handler-ordered residual scheduler.
5. Dispatch ability events to the ability resolver.
6. Dispatch other events to the caller-supplied base resolver.
7. Recheck effective ability at event execution.
8. Preserve held results and branch-budget restrictions.

Ability acquisition or reactivation after initial handler collection
is not automatically registered.

The scheduler does not automatically obtain effective speed evidence
or complete runtime handler metadata.

Diagnostic result flags:

- abilityScheduleCalculated: true on evaluated results.
- diagnosticOnly: true.
- executionAuthorized: false.
- formalEvidenceAuthorized: false.
- productionSelectionAuthorized: false.
- turnOutcomeCalculated: false.
- battleResultCalculated: false.

New test:

    tests/gen4_residual_ability_schedule_test.js

Validation:

- 44/44 core assertions.
- 300 deterministic repetitions.
- Existing regression tests passed.

Equal-speed Shed Skin interaction:

- Two possible complete-tie handler orders.
- Each order has probability 0.5.
- Each order branches into cure and retention.
- Four outcomes in total.
- Aggregated cure probability remains 0.33.
- Aggregated retention probability remains 0.67.

The earlier incorrect two-branch test expectation was corrected.
The scheduler implementation was not weakened to satisfy the test.

#### C-4-D-6-B: Complex natural residual reference

Group A:

- 30 scenarios.
- 960/960 comparisons passed.
- Weather, status, held items and ability interactions.
- Burn, poison and toxic damage.
- Leftovers, Black Sludge and status orbs.
- Weather-induced fainting.
- Final faint and replacement cases.
- Magic Guard.
- Normal order and Trick Room.
- Both active members' terminal HP effects.

Group B:

- 24 scenarios.
- 768/768 comparisons passed.
- Ingrain and Aqua Ring.
- Big Root recovery.
- Leech Seed and Liquid Ooze.
- Binding residual damage.
- Binding source fainting.
- Shed Skin and Bad Dreams interactions.
- Speed Boost before later residual fainting.
- Magic Guard and multiple indirect damage effects.

Combined:

- 54 scenarios.
- 1728/1728 comparisons passed.
- Mismatches: 0.
- Held: 0.
- Errors: 0.

The comparison establishes that observed Showdown outcomes are
contained in the predicted outcome branches.

It does not independently establish exact empirical probabilities
for every combined scenario.

#### C-4-D-6-C: Persistent complex reference

New test:

    tests/gen4_residual_ability_complex_reference_test.js

Implementation process:

- Recover the original 30-scenario reference source.
- Recover the original 24-scenario extension.
- Recover three literal patch pairs.
- Merge the verified scenario arrays.
- Preserve original group-specific random seed indexes.
- Adjust module imports for the permanent tests directory.
- Validate syntax and reference results before creating the file.
- Create the file without replacing existing files.

Verification:

- Recovered patch pairs: 3/3.
- Unique scenarios: 54/54.
- In-memory reference: 1728/1728.
- Persistent run 1: 1728/1728.
- Persistent run 2: 1728/1728.
- Total verification executions at this step: 5184 battles.
- Output reproducibility: PASS.
- Protected files: 2061/2061.
- New files: 1.

Persistent complex reference SHA256:

    FF2FCA7EA7004B0DB1063486AE9CCBD84F1ED99E50EF4E8C3CB55AD197B4D53A

The original history search incorrectly counted non-scenario name
definitions. Recovery was corrected by selecting exact history IDs
and extracting only the scenario array boundaries.

No arbitrary recovered PowerShell command was executed.

#### C-4-D-7-A: Final regression

- Development file syntax: 7/7 PASS.
- Previously verified hashes: 4/4 PASS.
- Related regression suites: 32/32 PASS.
- Failed suites: 0.
- Elapsed regression execution: 9.72 seconds.
- Protected files: 2062/2062 PASS.
- Original unrelated untracked files: 16 preserved.
- Local and remote checkpoint alignment: PASS.
- File modifications during audit: NONE.

#### C-4-D-7-B: Coverage and safety audit

- Coverage assertions: 22/22 PASS.
- Coverage failures: 0.
- Existing top-level source references to the new modules: 0.
- Development files verified: 7/7.
- Protected files: 2062/2062 PASS.
- Documented limitations: 8.
- File modifications during audit: NONE.

Reference evidence summary:

| Reference category | Passed |
|---|---:|
| Natural ability reference | 1632/1632 |
| Runtime handler order reference | 1536/1536 |
| Persistent ability reference | 1072/1072 |
| Persistent complex reference | 1728/1728 |
| Total reference comparisons | 5968/5968 |

Repeated reproducibility runs are excluded from the total.
These are reference comparisons, not necessarily distinct natural
battles in every reference category.

### Known limitations and deferred work

1. Berry and ability combined update integration is incomplete.
2. Ability acquisition or reactivation during residual processing
   is not automatically registered.
3. Runtime handler metadata must still be supplied by the caller.
4. Effective speed evidence must still be supplied by the caller.
5. External boost modifiers are not comprehensively supported.
6. Complete volatile and status lifecycle integration is incomplete.
7. Independent cartridge and Battle Revolution verification is pending.
8. Production selection and Dolphin integration are not authorized.

Additional restrictions:

- Do not interpret branch-support matching as exact probability
  validation for every complex scenario.
- Do not interpret Showdown behavior as independently confirmed
  Battle Revolution behavior.
- Do not connect the diagnostic ability schedule to production
  selection merely because the regression suites passed.
- Existing berry update integration can require speed reconfirmation
  after item, status, ability or speed-stage changes.
- Do not bypass that guard to integrate Speed Boost.
- Do not register inactive synthetic handlers merely to fill a
  schedule, because that may create artificial ties and branches.
- Preserve unresolved mechanics and missing evidence as held.

### Development workflow requirements

- Begin each resumed session by verifying the latest saved checkpoint.
- Use existing modules and interfaces before creating replacements.
- Do not repeat completed development steps without a regression,
  changed evidence or unresolved defect.
- Prefer read-only audits before implementation.
- Provide complete PowerShell blocks that can be pasted directly.
- Do not require manual editing of executable source files.
- Do not require downloading separate PowerShell scripts.
- Combine compatible operations to reduce paste frequency.
- Keep execution summaries compact.
- Continue to the next safe development step after a passing result.
- Avoid redundant confirmation requests.
- Verify exact approved file inventories.
- Protect unrelated tracked and untracked files.
- Use SHA256 manifests and strict UTF-8 source/document handling.
- Create new files without overwriting existing files.
- Back up approved documents before modifying them.
- Append development knowledge rather than replacing history.
- Keep production, desktop output and Dolphin operation separate.
- Save explicit checkpoints to GitHub and verify remote alignment.

### Next development entry

After this checkpoint is committed and verified remotely:

    C-4-D: COMPLETE within documented diagnostic scope.
    B-4: INCOMPLETE.
    NEXT: B-4-POST-D-GAP-REVIEW

The next step is a read-only gap review of the existing B-4 inventory.

Review priorities:

- Existing berry update and ability schedule compatibility.
- Residual effects not yet covered by the integrated scheduler.
- Remaining volatile duration and terminal-event mechanics.
- Perish Song and other terminal residual effects.
- Replacement timing and lifecycle evidence.
- Runtime ordering and speed evidence acquisition.
- Probability coverage and held-result propagation.
- Existing modules that can be reused without replacement.

The next step identifier is a review entry point, not a claim that
the remaining implementation order has already been finalized.

Do not restart C-4-D-1 through C-4-D-7 unless new evidence or
a regression requires a targeted review.

### Development file SHA256 manifest

- `src/gen4_residual_ability_event.js` : `11C8BB215B322330489A527ABCAFDD8EB37B05679FFED0CEA5F4A3163E685B09`
- `src/gen4_residual_ability_schedule.js` : `E867615CD25AD7CA7EA9EC3614BE6A7FEC06BC582CDD575A95D0784B796CAA9A`
- `tests/gen4_residual_ability_event_test.js` : `F694256CA68FD62C8FDBCC34CAE46A7B893B4A21BC8923E20FA0FEBA4C923633`
- `tests/gen4_residual_effective_ability_test.js` : `EBEF3CD6F4245002DC87C4DD317E939C9F06AB89B8EABA4E6458A67DCCB96E6B`
- `tests/gen4_residual_ability_reference_test.js` : `A370F0284BEE549411AA5173FA1FDE81EB2E33BC0E382FC354FB6D01A079D259`
- `tests/gen4_residual_ability_schedule_test.js` : `DAE7B78370E577D627479CBD742EBFC2873A151E9DE1ABCAC8B155EDB28156AC`
- `tests/gen4_residual_ability_complex_reference_test.js` : `FF2FCA7EA7004B0DB1063486AE9CCBD84F1ED99E50EF4E8C3CB55AD197B4D53A`

### Final regression suite inventory

- `tests/gen4_berry_confusion_integration_test.js` : PASS
- `tests/gen4_berry_consumption_test.js` : PASS
- `tests/gen4_berry_effect_test.js` : PASS
- `tests/gen4_berry_eligibility_test.js` : PASS
- `tests/gen4_berry_stat_effect_test.js` : PASS
- `tests/gen4_berry_status_effect_test.js` : PASS
- `tests/gen4_berry_update_boundary_test.js` : PASS
- `tests/gen4_binding_complex_residual_test.js` : PASS
- `tests/gen4_binding_lifecycle_test.js` : PASS
- `tests/gen4_binding_state_test.js` : PASS
- `tests/gen4_residual_ability_event_test.js` : PASS
- `tests/gen4_residual_ability_schedule_test.js` : PASS
- `tests/gen4_residual_ability_suppression_test.js` : PASS
- `tests/gen4_residual_berry_compatibility_test.js` : PASS
- `tests/gen4_residual_binding_event_test.js` : PASS
- `tests/gen4_residual_effective_ability_test.js` : PASS
- `tests/gen4_residual_embargo_event_test.js` : PASS
- `tests/gen4_residual_handler_order_test.js` : PASS
- `tests/gen4_residual_item_event_test.js` : PASS
- `tests/gen4_residual_orb_event_test.js` : PASS
- `tests/gen4_residual_order_test.js` : PASS
- `tests/gen4_residual_ordered_schedule_test.js` : PASS
- `tests/gen4_residual_recovery_event_test.js` : PASS
- `tests/gen4_residual_scheduler_test.js` : PASS
- `tests/gen4_residual_status_event_test.js` : PASS
- `tests/gen4_residual_update_integration_test.js` : PASS
- `tests/gen4_residual_update_projection_test.js` : PASS
- `tests/gen4_residual_weather_event_test.js` : PASS
- `tests/gen4_self_faint_action_test.js` : PASS
- `tests/gen4_self_faint_attack_turn_test.js` : PASS
- `tests/gen4_self_faint_terminal_test.js` : PASS
- `tests/gen4_self_faint_turn_adapter_test.js` : PASS


## C4-E-RECOVERY-CHECKPOINT-20261209

### Checkpoint classification

- Date: 2026-12-09.
- Branch: develop.
- Parent checkpoint:
  87a8b20485065f468fe2642b1ae9a8f9cb4ce59e.
- Scope: BI010-3-E-4-B-4-C-4-E.
- Classification: intermediate development recovery checkpoint.
- C-4-E is not complete.
- B-4 is not complete.
- Production battle selection and Dolphin execution remain unauthorized.

### Nightmare and Curse residual implementation

The following diagnostic modules are preserved:

- src/gen4_residual_volatile_damage_event.js
- src/gen4_volatile_damage_lifecycle.js
- src/gen4_residual_volatile_damage_integration.js

Nightmare and Curse use generation-four residual damage
of one quarter of base maximum HP, with integer rounding
and a minimum damage of one when damage is applicable.

Magic Guard prevents applicable indirect damage.
Confirmed ability suppression disables that protection.

Nightmare status lifecycle and Curse transfer lifecycle
are handled separately from direct residual callbacks.

The raw Nightmare callback intentionally does not infer
sleep-state validity from the callback invocation alone.
Status transitions and lifecycle reconciliation are
separate evidence boundaries.

Normal switching removes Nightmare and Curse from the
incoming active state unless a supported transfer applies.
Curse can be transferred through confirmed Baton Pass.
Nightmare is not transferred through Baton Pass.

The implemented switch reconciliation does not constitute
complete outgoing bench-state lifecycle reconciliation.

Confirmed faint transitions clear the supported volatile
damage effects. Other volatile lifecycle effects require
their own validated reconciliation.

### Handler-ordered diagnostic integration

The integration reuses the existing handler-order scheduler,
effective-ability resolution and ability residual adapters.

The supported volatile events are collected from confirmed
initial active states.

The current implementation does not establish complete
dynamic registration of newly acquired residual effects
during a residual phase.

Handler ordering uses supplied speed and metadata evidence.
Neutral priority/effect-order values used by historical
comparison fixtures are test assumptions, not general
production metadata verification.

The integration remains diagnostic-only.

### Persistent test assets

The following test modules are included:

- tests/gen4_residual_volatile_damage_event_test.js
- tests/gen4_volatile_damage_lifecycle_test.js
- tests/gen4_residual_volatile_damage_integration_test.js
- tests/gen4_residual_volatile_damage_reference_test.js
- tests/gen4_volatile_damage_lifecycle_reference_test.js
- tests/gen4_residual_volatile_damage_complex_reference_test.js

Historical reference work included direct callback,
natural lifecycle, complex interaction and lethal
boundary comparisons against Pokemon Showdown Gen 4.

### Historical combined residual evidence

The historical combined reference inventory consisted of:

- Group A: 33 scenarios, 1056 observations.
- Group B: 42 scenarios, 1344 observations.
- Total: 75 scenarios, 2400 observations.

Historical comparisons covered weather, burn, poison,
toxic poison, held items, recovery effects, Leech Seed,
binding, Nightmare, Curse and selected ability effects.

The historical replay classified 224 observations as
requiring berry-boundary integration.

Of the remaining 2176 observations, 2112 initially matched
and 64 were held by older effective-ability adapters.

The 64 held observations consisted of:

- magic_guard_suppressed: 32.
- binding_magic_guard_suppressed: 32.

The historical in-memory candidate replay matched
2176 of 2176 non-berry observations after the adapter fix.

IMPORTANT:
The full 2400-observation runtime dataset and its original
PowerShell session objects were not recovered in the
current session. The historical 2176/2176 result has not
been independently replayed after session recovery.

The historical result must not be promoted to current
full integration acceptance evidence.

### Effective-ability adapter correction

The following existing modules were minimally corrected:

- src/gen4_residual_weather_event.js
- src/gen4_residual_binding_event.js

Both now reuse the shared effective-ability resolution
contract rather than treating confirmed suppression as
an unknown effective ability.

The shared contract distinguishes:

- A known active ability: normalized ability identifier.
- Confirmed suppression: empty string.
- Unknown or contradictory evidence: null.

Confirmed suppression must not be conflated with
missing ability evidence.

Unknown and contradictory suppression evidence continues
to require a held result.

The following existing tests were updated to reflect
the corrected contract:

- tests/gen4_residual_weather_event_test.js
- tests/gen4_residual_binding_event_test.js

The old tests required all confirmed suppression states
to be held. That obsolete requirement was replaced by
the validated suppression behavior.

### Recovery validation

RECOVERY-1 recovered the nine pending source/test files
and the existing related regression inventory.

RECOVERY-2 reconstructed the four minimal patch candidates.

RECOVERY-3 identified and corrected a UTF-8 BOM handling
defect in the PowerShell development harness.

A culture-sensitive StartsWith comparison treated
the BOM character as ignorable even when the file had
no BOM. Subsequent Substring(1) removed the first
double quote from the strict-mode directive.

The corrected process uses byte-level BOM detection
and ordinal string comparisons.

All four candidates were reconstructed from the original
file bytes and verified against their exact replacement
anchors.

RECOVERY-4 initially passed all on-disk implementation
tests but was rolled back because Git newline warnings
were treated as terminating PowerShell errors.

RECOVERY-4-R1 corrected native command handling.
Only recognized LF/CRLF warnings for approved files
were accepted. Git configuration was not changed.

Confirmed recovery results:

- Candidate verification: 4/4.
- On-disk syntax: 4/4.
- Shared ability guards: 10/10.
- Related regression suites: 50/50.
- Direct tests: 2/2.
- Direct reproducibility: 2/2.
- Unchanged protected files: 2067/2067.
- Pending new files preserved: 9/9.
- Unrelated untracked files preserved: 16/16.

### Development workflow requirements

1. Start each resumed session with read-only validation.
2. Verify branch, local HEAD, remote HEAD and file scope.
3. Reuse existing modules before introducing new modules.
4. Keep diagnostic evidence separate from production state.
5. Combine safe PowerShell operations into one paste.
6. Do not request repeated approval between routine steps.
7. Return the next executable development step after
   receiving the compact execution summary.
8. Capture native exit codes immediately.
9. Do not treat all native stderr output as a failure.
10. Accept only explicitly recognized benign warnings.
11. Never suppress genuine Git, Node or test failures.
12. Detect UTF-8 BOM by bytes, not culture-sensitive
    string comparison.
13. Preserve source encoding and newline convention.
14. Verify exact replacement anchors and candidate hashes.
15. Back up approved files before writing.
16. Do not modify unrelated files or untracked assets.
17. Never use blanket git add or destructive Git cleanup.
18. Persist important checkpoints outside volatile
    PowerShell session variables.
19. Preserve executable reference generators, inputs,
    outputs, hashes and scenario inventories when available.
20. Keep historical results distinct from current replayed
    results.
21. Do not claim completion from a historical test count
    alone.
22. Keep production execution and Dolphin disabled during
    diagnostic development.
23. Use compact FINAL SUMMARY output, with detailed
    diagnostics limited to the first relevant failures.

### Next development step

RECOVERY-SAVE is an intermediate preservation checkpoint.

NEXT: C-4-E-5-C-3-A-RECOVERY-REFERENCE.

Reconstruct and persist the original 75-scenario,
2400-observation reference inventory.

Recover the reference generators and conversion contracts
from persistent tests and available development evidence.

Verify the reconstructed inventory rather than assuming
that the previous session data is still available.

Revalidate the 2176 non-berry observations using the
corrected on-disk weather and binding adapters.

After successful replay:

- C-4-E-5-C-3-B: berry update-boundary integration.
- C-4-E-5-C-4: complete combined reference comparison.
- C-4-E-5-C-5: probability, terminal, replacement and
  invalid-evidence boundary verification.
- C-4-E-5-C-6: persistent combined regression tests.
- C-4-E-6: documentation and intermediate save.

The remaining residual mechanics and full B-4 integration
must be evaluated separately.
