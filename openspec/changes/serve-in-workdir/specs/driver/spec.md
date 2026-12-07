## ADDED Requirements

### Requirement: The server runs in the fixture's project directory

The driver MUST start each fixture's OpenCode server with its working directory set to that fixture's project directory: the workdir its setup script built, or the fixture directory when there's no setup script. The driver's own working directory MUST be the same before and after.

#### Scenario: A command reads a file through shell expansion
- **GIVEN** a fixture whose setup script writes `input.md` into its workdir, and a command whose template contains `` !`cat input.md` ``
- **WHEN** the driver runs the command
- **THEN** the template expands to the workdir's `input.md`, not a file in the directory the driver was launched from

#### Scenario: The server fails to start
- **GIVEN** a server that exits or times out while starting
- **WHEN** `start()` rejects
- **THEN** the driver's working directory is what it was before
