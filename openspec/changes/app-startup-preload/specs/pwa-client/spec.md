## ADDED Requirements

### Requirement: Startup preloading with a splash screen
When an app screen (any route except the landing page `/`) opens, the app SHALL show a splash screen immediately and, before showing the first screen, load in parallel the code of all screens and the data of the main tabs. It SHALL show the app after everything has loaded or after at most 8 seconds, whichever comes first, continuing to load anything missing in the background.

#### Scenario: Normal start
- **WHEN** the user opens the app with a working connection
- **THEN** a splash with loading progress is shown until all screens and tab data are loaded, and afterwards switching tabs shows content without a loading spinner

#### Scenario: Slow or failing network
- **WHEN** some preload requests have not finished after 8 seconds or have failed
- **THEN** the app opens anyway and the missing parts load in the background

#### Scenario: Landing page
- **WHEN** the user opens the landing page `/`
- **THEN** it renders immediately without the splash, preloading runs in the background, and if the user enters the app before it finishes, the app shows the loading screen until it does

#### Scenario: App fails to start
- **WHEN** the app's JavaScript has not started 20 seconds after an app route was opened
- **THEN** the splash shows an error message and a "Odśwież" button instead of loading forever
