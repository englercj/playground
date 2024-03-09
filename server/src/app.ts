import { logger } from './lib/logger';
import * as server from './server';

// Starts the server and notifies PM2 we are online
async function startup()
{
    await server.start();

    if (process.send)
        process.send('ready');

    logger.info('Application is up and ready.');
}

// Shuts down the server and exits
let isShuttingDown = false;
async function shutdown()
{
    if (isShuttingDown)
        return;

    isShuttingDown = true;
    logger.info('Application performing graceful shutdown.');

    // Stops the server from accepting new connections and finishes existing connections.
    try
    {
        await server.close();
        logger.info('Application graceful shutdown complete.');
    }
    catch (err)
    {
        logger.error({ err }, 'Application graceful shutdown failed, stopping process.');
        process.exit(1);
    }
}

// MAIN
(async () =>
{
    process.on('SIGINT', async () =>
    {
        logger.info('SIGINT signal received.');
        await shutdown();
    });

    process.on('message', async (msg) =>
    {
        if (msg == 'shutdown')
        {
            logger.info('Shutdown message received.');
            await shutdown();
        }
    });

    try
    {
        await startup();
    }
    catch (err)
    {
        logger.error({ err }, 'Application startup failed, stopping process.');
        process.exit(1);
    }
})();
