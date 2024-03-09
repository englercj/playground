process.env.NODE_ENV = 'test';

import * as restify from 'restify';
import supertest from 'supertest';
import { start, close } from '../../src/server';
import { db } from '../../src/lib/db';
import { Sequelize } from 'sequelize';

let app: restify.Server = null;
export let request: supertest.Agent = null;

// run the server before all tests
before(async () =>
{
    await db.sync({ force: true });
    const appInstance = await start();

    app = appInstance;
    request = supertest(app.url);
});

// close server when tests complete
after(async () =>
{
    await close();
});

export function clearDb(): Promise<Sequelize>
{
    return db.sync({ force: true });
}
