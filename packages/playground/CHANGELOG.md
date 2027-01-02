# Changelog

## 0.1.0-beta.10

### Minor Changes

- cd453a1: Copy generated fixtures as JSON directly from the playground. Copying is user-initiated and write-only, and the existing download remains available when copying is unavailable.

### Patch Changes

- Updated dependencies [2463152]
- Updated dependencies [2463152]
- Updated dependencies [2463152]
- Updated dependencies [2463152]
- Updated dependencies [2463152]
  - @mimlet/core@0.1.0-beta.10
  - @mimlet/json-schema@0.1.0-beta.10

## 0.1.0-beta.9

### Patch Changes

- Updated dependencies [b8cc636]
- Updated dependencies [14e2c9c]
  - @mimlet/json-schema@0.1.0-beta.9
  - @mimlet/core@0.1.0-beta.9

## 0.1.0-beta.8

### Patch Changes

- Updated dependencies [f9f37ba]
- Updated dependencies [f9f37ba]
  - @mimlet/core@0.1.0-beta.8
  - @mimlet/json-schema@0.1.0-beta.8

## 0.1.0-beta.7

### Patch Changes

- Updated dependencies [d1d3fd6]
- Updated dependencies [d1d3fd6]
- Updated dependencies [d1d3fd6]
  - @mimlet/core@0.1.0-beta.7
  - @mimlet/json-schema@0.1.0-beta.7

## 0.1.0-beta.6

### Patch Changes

- Updated dependencies [feada79]
- Updated dependencies [feada79]
- Updated dependencies [53d28b9]
  - @mimlet/core@0.1.0-beta.6
  - @mimlet/json-schema@0.1.0-beta.6

## 0.1.0-beta.5

### Patch Changes

- Updated dependencies [659949f]
- Updated dependencies [659949f]
- Updated dependencies [eca2898]
- Updated dependencies [eca2898]
  - @mimlet/core@0.1.0-beta.5
  - @mimlet/json-schema@0.1.0-beta.5

## 0.1.0-beta.4

### Patch Changes

- ae36328: The playground offers the new `realistic` profile.
- Updated dependencies [62b95de]
- Updated dependencies [ae36328]
- Updated dependencies [ae36328]
- Updated dependencies [c1282f7]
  - @mimlet/core@0.1.0-beta.4
  - @mimlet/json-schema@0.1.0-beta.4

## 0.1.0-beta.3

### Patch Changes

- @mimlet/core@0.1.0-beta.3
  - @mimlet/json-schema@0.1.0-beta.3

## 0.1.0-beta.2

### Patch Changes

- Updated dependencies [f430f44]
  - @mimlet/core@0.1.0-beta.2
  - @mimlet/json-schema@0.1.0-beta.2

## 0.1.0-beta.1

### Patch Changes

- Updated dependencies [536ca1e]
- Updated dependencies [21315c1]
- Updated dependencies [3cd081a]
- Updated dependencies [a69850d]
  - @mimlet/core@0.1.0-beta.1
  - @mimlet/json-schema@0.1.0-beta.1

## 0.1.0-beta.0

### Patch Changes

- Updated dependencies
- Updated dependencies [eba145d]
- Updated dependencies [eba145d]
- Updated dependencies [eba145d]
  - @mimlet/core@0.1.0-beta.0
  - @mimlet/json-schema@0.1.0-beta.0

## 0.1.0-alpha.4

### Patch Changes

- @mimlet/core@0.1.0-alpha.4
  - @mimlet/json-schema@0.1.0-alpha.4

## 0.1.0-alpha.3

### Patch Changes

- Updated dependencies [5bf6cd2]
  - @mimlet/core@0.1.0-alpha.3
  - @mimlet/json-schema@0.1.0-alpha.3

## 0.1.0-alpha.2

### Patch Changes

- 7902ed1: Run JSON generation in a bounded child process and wait for its exit on cancellation or timeout. This prevents native regex work from retaining generation slots when worker-thread termination stalls. Keep the loopback-only protocol, input/output limits, heap limits and concurrency ceiling unchanged.
- Updated dependencies [7fbd5f2]
  - @mimlet/core@0.1.0-alpha.2
  - @mimlet/json-schema@0.1.0-alpha.2

## 0.1.0-alpha.1

### Patch Changes

- @mimlet/core@0.1.0-alpha.1
  - @mimlet/json-schema@0.1.0-alpha.1

## 0.1.0-alpha.0

Initial prerelease source for @mimlet/playground.

Local-only schema playground with interruptible data-only fixture generation.

The package README defines supported behavior, tested dependency versions, and
explicit limitations. This changelog does not assert that the version has been
published or that every schema can be generated automatically.
