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
