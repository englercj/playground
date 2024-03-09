import * as path from 'path';
import { Umzug, SequelizeStorage } from 'umzug';
import { logger } from './lib/logger';
import { db } from './lib/db';

const migrationsGlob = path.join(__dirname, 'migrations', '*.{ts,js}');

const umzugLogger = logger.child({ umzug: true }, true);
const umzug = new Umzug({
    storage: new SequelizeStorage({
        sequelize: db,
        tableName: 'schema_migrations',
        columnName: 'migration',
    }),
    logger: umzugLogger,
    context: db.getQueryInterface(),
    migrations: {
        // The version of glob that umzug uses requires forward slashes.
        glob: migrationsGlob.replace(/\\/g, '/'),
    },
});

(async () =>
{
    try
    {
        await umzug.up();
        await db.close();
    }
    catch (err)
    {
        logger.fatal({ err }, 'Umzug migration failure.');
        process.exit(1);
    }
})();
