# refill-prediction Specification

## Purpose
Short-horizon prediction of whether a machine is available or will be emptied, behind a stable interface.

## Requirements
### Requirement: Prediction interface
The system SHALL expose the prediction through a stable interface, `predict(machineId, horizonMin)`. It SHALL return:
- `pAvailable`: the probability the machine accepts containers at the horizon
- `pEmptied`: for machines currently FULL, the probability they are emptied within the horizon
- `basis`: `profile`, `district_prior` or `insufficient_data`

#### Scenario: Full machine prediction
- **WHEN** a client requests a 60-minute prediction for a machine that is currently FULL
- **THEN** the response contains `pEmptied` between 0 and 1 and a `basis`

### Requirement: Hour-of-week heuristic model
The initial model SHALL build a profile for each machine and hour of the week, using EWMA over the last 8 weeks. The profile SHALL come from FULL→WORKING transitions, taken from telemetry emptied events when they are available and from report transitions otherwise. Profiles for machines with little data SHALL be pulled towards the district average.

#### Scenario: New machine
- **WHEN** a machine has fewer than 5 observed transitions
- **THEN** its prediction uses the district prior and `basis` is `district_prior`

### Requirement: Batch recomputation
Profiles SHALL be recomputed at least hourly by a worker job and cached. Prediction requests SHALL NOT trigger recomputation.

#### Scenario: Request latency
- **WHEN** a prediction is requested
- **THEN** it is served from cache without querying raw events

### Requirement: Honest UI
The app SHALL show a prediction only when `basis` is not `insufficient_data`. It SHALL phrase the prediction as a probability, for example "Prawdopodobnie opróżniony w ciągu godziny (70%)".

#### Scenario: Insufficient data
- **WHEN** `basis` is `insufficient_data`
- **THEN** no prediction is displayed

### Requirement: Replaceable model
A different model, such as gradient boosting or a survival model, SHALL be able to replace the heuristic model without changing the interface or its clients. Prediction accuracy SHALL be tracked against observed outcomes.

#### Scenario: Accuracy tracking
- **WHEN** a prediction's horizon elapses
- **THEN** the observed outcome is recorded and the model's calibration metric is updated

