## ADDED Requirements

### Requirement: CSV export of tallies

The system SHALL render word tallies as CSV with a `word,count` header
row followed by one row per word, ordered by count descending and then
alphabetically.

#### Scenario: Ordered export

- **WHEN** tallies `{a: 3, b: 1}` are exported
- **THEN** the output is `word,count`, `a,3`, `b,1`, each line ending in `\n`

### Requirement: Export limit

The system SHALL export only the first `limit` rows when a limit is given
and SHALL reject a negative limit with `ValueError`.

#### Scenario: Limited export

- **WHEN** tallies `{a: 3, b: 1}` are exported with `limit=1`
- **THEN** the output is `word,count` and `a,3`

### Requirement: Quoting

Words containing commas or quotes SHALL be quoted per RFC 4180.

#### Scenario: Comma in a word

- **WHEN** the tally holds the word `x,y`
- **THEN** its row is `"x,y",1`
