import * as migration_20261207_171950_initial from './20261207_171950_initial';
import * as migration_20261207_175847_survey_engine from './20261207_175847_survey_engine';
import * as migration_20261207_183321_results from './20261207_183321_results';
import * as migration_20261207_195147_library from './20261207_195147_library';
import * as migration_20261207_205150_storage_fields from './20261207_205150_storage_fields';
import * as migration_20261207_224108_reports from './20261207_224108_reports';
import * as migration_20261208_013841_admin_extras from './20261208_013841_admin_extras';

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
  {
    up: migration_20261207_195147_library.up,
    down: migration_20261207_195147_library.down,
    name: '20261207_195147_library',
  },
  {
    up: migration_20261207_205150_storage_fields.up,
    down: migration_20261207_205150_storage_fields.down,
    name: '20261207_205150_storage_fields',
  },
  {
    up: migration_20261207_224108_reports.up,
    down: migration_20261207_224108_reports.down,
    name: '20261207_224108_reports',
  },
  {
    up: migration_20261208_013841_admin_extras.up,
    down: migration_20261208_013841_admin_extras.down,
    name: '20261208_013841_admin_extras'
  },
];
