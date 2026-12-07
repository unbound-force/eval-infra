## ADDED Requirements

### Requirement: A fixture's server stops before the next fixture starts

The driver's `stop()` MUST NOT return while the server's port still accepts connections, until `stopTimeout` has passed. While the port is busy it MUST signal the server again. At the timeout it MUST log that the server is still running and return without throwing.

#### Scenario: The server ignores the first SIGTERM
- **GIVEN** a server that keeps running after the first SIGTERM and exits on the second
- **WHEN** the driver stops it
- **THEN** the server receives a second SIGTERM, and when `stop()` returns its port is free

#### Scenario: The server never exits
- **GIVEN** a server that ignores every SIGTERM
- **WHEN** the driver stops it
- **THEN** `stop()` returns after `stopTimeout` and logs that the server is still running
