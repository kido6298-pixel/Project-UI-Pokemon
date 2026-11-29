# BI010 Strategy Evaluation Specification

## 1. Scope and status

Project: Project U.I. Pokemon.

Target rules:
- Generation IV singles.
- Six registered Pokemon, three selected Pokemon.
- Level 50 battle target.
- Pokemon Showdown simulation and future Dolphin integration.

This specification records the diagnostic strategy foundation
through BI010-3-E-3-D and the archive checkpoint.

The production AI has not been replaced.
The new evaluation modules are diagnostic components.

## 2. Baseline and motivation

The corrected BI010 baseline benchmark contains 300 battles.

| Opponent | Wins | Losses | Draws |
|---|---:|---:|---:|
| Random | 88 | 12 | 0 |
| v0.5 | 54 | 45 | 1 |
| v0.5 optimized | 54 | 45 | 1 |
| Total | 196 | 102 | 2 |

Overall win rate: 65.33 percent.

The original benchmark result interpretation contained
a winner-label versus player-side comparison error.
The corrected report is the authoritative result for this run.

The benchmark used restricted teams and attack options.
It does not establish general competitive performance.

Observed limitations:
- Incomplete legal action evaluation.
- Unsupported status and complex attack actions.
- Incomplete switch and position evaluation.
- Limited opponent action prediction.
- Score calibration not completed.
- Production observation and execution remain separate.

## 3. Architectural separation

The diagnostic evaluation architecture separates:

1. Legal action enumeration.
2. Move classification.
3. Mechanical calculation.
4. Conditional turn outcome distribution.
5. Common strategic utility scoring.
6. Scenario aggregation.
7. Diagnostic candidate reporting.
8. Future production authorization.

A mechanical calculation result is not an execution command.
A diagnostic score is not formal battle evidence.
An incomplete evaluation must not silently become
a complete strategic recommendation.

## 4. Action inventory

Implementation:
- src/strategic_action_inventory.js
- src/agents/strategic_agent_inventory.js

Tests:
- tests/strategic_action_inventory_test.js
- tests/strategic_agent_inventory_test.js

Responsibilities:
- Enumerate legal actions.
- Preserve legal action ordering and identity.
- Classify attacks, status moves, switches,
  forced switches, team preview and unknown actions.
- Preserve unevaluated actions in the inventory.
- Track evaluation status, score and reason.
- Detect incomplete diagnostic coverage.

Evaluation coverage and legal action management
are distinct concepts.

The diagnostic agent wrapper does not replace
the existing production selection algorithm.

## 5. Common strategic score

Implementation:
- src/strategic_action_score.js

Test:
- tests/strategic_action_score_test.js

Score schema:
- Schema version: 1.
- Scale: experimental_utility_v1.

| Component | Default weight |
|---|---:|
| damage | 1.00 |
| survival | 1.00 |
| knockout | 1.00 |
| status | 0.60 |
| boost | 0.60 |
| position | 0.50 |
| future | 0.85 |
| risk | 0.50 |
| cost | 1.00 |

Risk and cost are subtracted.
Other components are added with their respective weights.

Component values must be finite and within their schema bounds.
Weights must be finite and within the supported range.
Outcome probabilities must form a valid distribution.

These weights are experimental defaults.
They have not been calibrated through competitive battle results.

Unsupported components are not evidence of zero strategic value.

## 6. Conditional attack evaluation

Implementations:
- src/strategic_attack_score.js
- src/strategic_attack_inventory.js

Tests:
- tests/strategic_attack_score_test.js
- tests/strategic_attack_inventory_test.js
- tests/strategic_attack_real_damage_test.js

Responsibilities:
- Evaluate conditional damage distributions.
- Evaluate expected HP changes.
- Evaluate own and enemy knockout probabilities.
- Convert outcomes into common strategic score components.
- Aggregate caller-supplied enemy scenarios.
- Preserve unsupported action classifications.

Damage utility uses enemy HP loss normalized by enemy maximum HP.

Survival utility uses own HP change normalized by own maximum HP.

Knockout utility distinguishes enemy and own knockout outcomes.

These components describe conditional attack exchanges,
not complete battle-winning probabilities.

## 7. Residual and terminal resolution

Implementations:
- src/attack_residual_resolution.js
- src/attack_residual_compat.js

Existing implementations modified:
- src/attack_turn.js
- src/attack_turn_fast.js

Tests:
- tests/attack_residual_resolution_test.js
- tests/attack_residual_integration_test.js

Responsibilities:
- Resolve known terminal battle states.
- Distinguish fainted active Pokemon from eliminated teams.
- Avoid residual damage after a confirmed terminal state.
- Preserve explicit residual ordering requirements.
- Hold unresolved terminal or residual situations.

An explicit residual context is supported.
Legacy compatibility remains available when no explicit
context is supplied.

The legacy compatibility path must not be treated
as complete Generation IV residual mechanics.

## 8. Special move profile

Implementation:
- src/strategic_move_profile.js

Test:
- tests/strategic_move_profile_test.js

Responsibilities:
- Identify move mechanics.
- Distinguish ordinary and special attack evaluation.
- Preserve unsupported mechanics for later implementation.

## 9. Special move power

Implementation:
- src/gen4_special_move_power.js

Test:
- tests/gen4_special_move_power_test.js

Supported mechanics:

### 9.1 Gyro Ball

Power = min(150, max(1, floor(25 * enemySpeed / ownSpeed) + 1)).

Effective speeds must be valid positive integers.
Trick Room changes action order, not the speed ratio itself.

### 9.2 Grass Knot and Low Kick

Target weight in kilograms determines base power.

| Target weight | Power |
|---|---:|
| Less than 10 kg | 20 |
| 10 to less than 25 kg | 40 |
| 25 to less than 50 kg | 60 |
| 50 to less than 100 kg | 80 |
| 100 to less than 200 kg | 100 |
| 200 kg or more | 120 |

### 9.3 Hidden Power

Generation IV type and power are derived from all six IVs.

- Type uses the least significant IV bits.
- Power uses the second least significant IV bits.
- Power range: 30 to 70.
- Explicit typed move names must match the IV-derived type.
- Conflicting typed move names are rejected.

### 9.4 Fixed damage

- Seismic Toss: attacker level.
- Night Shade: attacker level.
- Dragon Rage: 40 HP.
- Sonic Boom: 20 HP.

Type immunity and applicable mechanical conditions
must be handled by the damage calculation layer.

## 10. Special move damage

Implementation:
- src/gen4_special_move_damage.js

Test:
- tests/gen4_special_move_damage_test.js

Responsibilities:
- Validate Pokemon calculation inputs.
- Resolve special move power and type.
- Calculate conditional damage rolls.
- Preserve current HP and maximum HP.
- Report damage range and knockout-on-hit probability.
- Preserve diagnostic authorization flags.

Gyro Ball uses a controlled proxy move calculation
with the resolved base power.

Hidden Power uses the resolved type and power.

This layer is not a complete move legality validator.
It does not independently establish full turn outcomes.

## 11. Effective speed integration

Implementation:
- src/gen4_special_move_speed.js

Test:
- tests/gen4_special_move_speed_test.js

Responsibilities:
- Resolve effective speeds through the existing Gen IV adapter.
- Supply the correct speed ratio for Gyro Ball.
- Validate caller-supplied speed contexts.
- Reconcile supported weather context.
- Reject conflicting external speed overrides.

Speed contexts and damage field contexts are not
a complete substitute for a verified battle state.

## 12. Conditional special attack exchange

Implementation:
- src/gen4_special_attack_turn.js

Test:
- tests/gen4_special_attack_turn_test.js

Responsibilities:
- Evaluate ordinary and supported special attacks together.
- Resolve action priority and effective speed ordering.
- Evaluate outgoing and incoming damage.
- Calculate conditional attack outcome distributions.
- Preserve residual compatibility and explicit context.
- Hold unresolved action order and unsupported mechanics.

Supported combinations:
- ordinary versus ordinary.
- special versus ordinary.
- ordinary versus special.
- special versus special.

Unknown Quick Claw or Custap activation can require
a held evaluation.

Action-order probability is not equivalent to
complete action-success probability.

## 13. Special attack strategic scoring

Implementation:
- src/gen4_special_attack_score.js

Test:
- tests/gen4_special_attack_score_test.js

Public functions:
- evaluateSpecialAttack.
- evaluateSpecialAttackScenarios.

Single evaluation:
- Validate input and score weights.
- Obtain conditional attack prediction.
- Convert prediction to common strategic utility.
- Return diagnostic score and expected outcome metrics.
- Return held status when required mechanics are unresolved.

Scenario evaluation:
- Accept caller-supplied enemy scenarios.
- Validate finite probabilities and probability sum.
- Support one to 64 scenarios.
- Exclude zero-probability scenarios.
- Aggregate expected utility and outcome metrics.
- Hold the aggregate if a positive-probability
  scenario cannot be evaluated.

Scenario probabilities are supplied by the caller.
They are not automatically inferred enemy action probabilities.

## 14. Verification results

| Stage | Result |
|---|---|
| Special power foundation | PASS |
| Special damage calculation | PASS |
| Effective speed integration | PASS |
| Conditional attack exchange | PASS |
| Common score integration | PASS |
| End-to-end integration | 320/320 |
| Weighted scenario groups | 10/10 |
| Deterministic integration replay | 3200/3200 |
| Integration regression suites | 21/21 |
| Post-archive regression suites | 21/21 |
| Post-archive protected files | 1924/1924 |

C-4 verification:
- Single attack scoring: 20/20.
- Common score compatibility: PASS.
- Weighted scenarios: PASS.
- Custom weights: PASS.
- Incomplete scenario protection: PASS.
- Zero-weight exclusion: PASS.
- Named invalid inputs: 12/12.
- Deterministic evaluations: 2100/2100.
- Mutation isolation: PASS.
- Regression suites: 13/13.

The integration fixtures test mechanical behavior.
They are not restricted to legal learned movesets.

## 15. Known limitations

The following remain incomplete or unverified:

- Complete move legality validation.
- Complete special attack action inventory integration.
- Explosion and Self-Destruct mechanics.
- Recoil and draining effects.
- Conditional attack success.
- Pursuit and switching interaction.
- Counter, Mirror Coat and Endeavor.
- Multi-hit and multi-turn mechanics.
- Complete critical hit distributions.
- Complete secondary effects.
- Full paralysis action-failure handling.
- Complete status and support move scoring.
- Complete switch and positional scoring.
- Full weather and suppression interaction.
- Complete residual mechanics.
- Opponent action probability estimation.
- Complete hidden-information uncertainty integration.
- Score calibration.
- Competitive win-rate validation.
- Production AI replacement.
- Autonomous Dolphin execution.

Unsupported mechanics must remain explicitly unsupported
or held until independently validated.

## 16. Safety boundaries

Diagnostic evaluation does not authorize:

- Production action selection.
- Formal evidence generation.
- Persistent opponent inference updates.
- Dolphin input.
- Controller input.
- Automatic move execution.

Relevant diagnostic flags must remain false
for execution and formal evidence authorization.

Production integration requires a separate verified stage.

## 17. File organization

Archive root:
Documents/Project-UI-Pokemon_Archive

Subdirectories:
- reports
- benchmarks
- backups
- retired
- manifests

Desktop archive:
- 16 historical reports.
- 4 historical benchmark results.
- 20 verified files.
- Original size: 44.383 MB.
- Compressed size: 2.802 MB.

Repository archive:
- 7 historical backups.
- 2 historical diagnostic logs.
- 9 verified files.
- Original size: 0.769 MB.
- Compressed size: 0.640 MB.
- 78 remaining candidates preserved.

Combined:
- 29 archived originals.
- 4 verified ZIP archives.
- All archived file contents verified by SHA256.

Active source, tests, baseline logs, knowledge history,
live battle data and required reference data are preserved.

Future reports must not be written to the Desktop.

## 18. Archive restoration

Consult the corresponding manifest before restoration.

Each archived file record contains:
- Original path.
- Archive path.
- Archive entry.
- Original byte count.
- SHA256.
- Original modification time.
- Archive reason.

Verify the archive SHA256.
Extract to a temporary directory.
Verify the individual file SHA256.
Check for destination conflicts.
Restore only the required file.
Do not overwrite newer active files automatically.

## 19. Next development sequence

Recommended next step:
BI010-3-E-4-A.

Integrate supported special attacks into the existing
diagnostic legal action inventory.

Requirements:
- Preserve legal action identity.
- Preserve ordinary attack compatibility.
- Evaluate supported special attacks.
- Hold unsupported enemy scenarios.
- Preserve unsupported status and switch actions.
- Prevent incomplete coverage from authorizing selection.
- Keep production selection and execution disabled.

Subsequent work:
- Remaining complex attack mechanics.
- Status and support action evaluation.
- Switch and position evaluation.
- Strategic score calibration.
- Opponent and HP uncertainty evaluation.
- Controlled simulation and regression.
- Guarded production integration.

## 20. Checkpoint conclusion

The special attack evaluation foundation is complete
within the tested conditional mechanics scope.

The complete battle strategy AI is not complete.

The archive checkpoint preserves prior research results
and separates obsolete artifacts from active development.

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
