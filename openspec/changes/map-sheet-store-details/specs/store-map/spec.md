## ADDED Requirements

### Requirement: Phone map with a details bottom sheet
On phones, selecting a machine from the nearby list or the map SHALL keep the user on the map: the map SHALL zoom to the machine and the bottom sheet SHALL show the machine's details with a way back to the list, and the selection SHALL be reflected in the URL so the back gesture returns to the list. Touching the map (dragging, zooming or tapping an empty spot) or pressing "locate me" SHALL collapse the sheet to its minimum height. Swiping the sheet's content upward SHALL raise the sheet, following the finger, up to almost full screen before the content scrolls.

#### Scenario: Pick from the list
- **WHEN** the user taps "Piotrkowska 112" in the nearby list
- **THEN** the map flies to it, the sheet shows its status, actions, accepted containers and 24 h history, and the URL becomes `/mapa?store=<id>`

#### Scenario: Back to the list
- **WHEN** the details sheet is open and the user presses back
- **THEN** the sheet shows the nearby list again

#### Scenario: Touching the map
- **WHEN** the sheet is at half height and the user drags the map or taps "locate me"
- **THEN** the sheet collapses to its minimum height

#### Scenario: Scrolling raises the sheet
- **WHEN** the sheet is at half height and the user swipes its content upward
- **THEN** the sheet grows with the finger and settles at full height before the list scrolls
