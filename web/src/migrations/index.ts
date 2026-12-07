import * as migration_20261207_171950_initial from './20261207_171950_initial'
import * as migration_20261207_175847_survey_engine from './20261207_175847_survey_engine'
import * as migration_20261207_183321_results from './20261207_183321_results'

export const migrations = [
  {
    up: migration_20261207_171950_initial.up,
    down: migration_20261207_171950_initial.down,
    name: '20261207_171950_initial',
  },
  {
    up: migration_20261207_175847_survey_engine.up,
    down: migration_20261207_175847_survey_engine.down,
    name: '20261207_175847_survey_engine',
  },
  {
    up: migration_20261207_183321_results.up,
    down: migration_20261207_183321_results.down,
    name: '20261207_183321_results',
  },
]
