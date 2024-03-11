/**
 * Main application bootstrap, creates the necessary objects and provides
 * a `.start()` method to kick off the server.
 */
import { promisify } from 'util';
import { setupMiddleware } from './middleware';
import { setupRoutes } from './routes/index';
import { setupModels } from './models/index';
import { logger } from './lib/logger';
import { db } from './lib/db';
import * as restify from 'restify';
import * as config from './config';

let app: restify.Server = null;

export async function start(): Promise<restify.Server>
{
    app = restify.createServer({ log: logger, name: 'playground-server' });

    // Initialize
    setupMiddleware(app);
    setupRoutes(app);
    setupModels(db);

    // Start listening for connections
    await db.authenticate();
    logger.info('Connected to DB.');

    await promisify(app.listen).call(app, config.port, config.host);
    logger.info('%s listening to: %s', app.name, app.url);

    return app;
}

export function close(): Promise<void>
{
    if (!app)
        return Promise.resolve();

    return new Promise<void>((resolve, reject) =>
    {
        app.close(() => resolve());
    }).then(() => db.close());
}
