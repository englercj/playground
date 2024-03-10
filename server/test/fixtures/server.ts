process.env.NODE_ENV = 'test';

import * as restify from 'restify';
import supertest from 'supertest';
import { Sequelize } from 'sequelize';
import { beforeAll, afterAll } from 'vitest';
import { start, close } from '../../src/server';
import { db } from '../../src/lib/db';

let app: restify.Server = null;
export let request: supertest.Agent = null;

// run the server before all tests
beforeAll(async () =>
{
    await db.sync({ force: true });
    const appInstance = await start();

    app = appInstance;
    request = supertest(app);
});

// close server when tests complete
afterAll(async () =>
{
    await close();
});

export function clearDb(): Promise<Sequelize>
{
    return db.sync({ force: true });
}
