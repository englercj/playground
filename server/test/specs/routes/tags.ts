import * as CODES from 'http-codes';
import * as supertest from 'supertest';
import { beforeAll, expect, suite, test } from 'vitest';
import { request, clearDb } from '../../fixtures/server';
import { Tag } from '../../../src/models/Tag';
import { ITag } from '../../../../shared/types';

const testTagData: ITag = {
    name: 'test',
};

function createTag()
{
    return (new Tag(testTagData)).save();
}

suite('/api/tags', () =>
{
    beforeAll(async () =>
    {
        await clearDb();
        await createTag();
    });

    test('GET search should return 1 result', async () =>
    {
        const res = await request.get(`/api/tags?q=test`)
            .expect(CODES.OK);

        expect(res.body).to.be.an('array').with.length(1);
        checkTagData(res.body[0]);
    })

    test('GET search with no results should return 404', () =>
    {
        return request.get('/api/tags?q=nope')
            .expect(CODES.NOT_FOUND);
    });

    test('GET empty search query should return 422', () =>
    {
        return request.get('/api/tags?q=')
            .expect(CODES.UNPROCESSABLE_ENTITY);
    });
});

suite('/api/tag', () =>
{
    beforeAll(async () =>
    {
        await clearDb();
        await createTag();
    });

    test('POST creates a new tag', async () =>
    {
        const res = await request.post('/api/tag')
            .send(testTagData)
            .expect(CODES.CREATED)
            .expect(confirmTagResponse());

        const item = res.body;

        await request.get(`/api/tag/${item.id}`)
            .expect(CODES.OK)
            .expect(confirmTagResponse());
    });

    test('POST without name returns 422', async () =>
    {
        return request.post('/api/tag')
            .send({})
            .expect(CODES.UNPROCESSABLE_ENTITY);
    });
});

suite('/api/tag/:id', () =>
{
    beforeAll(async () =>
    {
        await clearDb();
        await createTag();
    });

    test('GET should return the test tag', () =>
    {
        return request.get(`/api/tag/1`)
            .expect(CODES.OK)
            .expect(confirmTagResponse());
    });

    test('GET non-existant id should return 404', () =>
    {
        return request.get('/api/tag/0')
            .expect(CODES.NOT_FOUND);
    });

    test('PUT updates a tag', async () =>
    {
        const name = 'new-name';

        const res = await request.put('/api/tag/1')
            .send({ name })
            .expect(CODES.OK);

        expect(res.body).to.have.property('name', name);
    });

    test('PUT without name returns 422', () =>
    {
        return request.put('/api/tag/1')
            .send({})
            .expect(CODES.UNPROCESSABLE_ENTITY);
    });
});

function confirmTagResponse()
{
    return (res: supertest.Response) =>
    {
        checkTagData(res.body);
    };
}

function checkTagData(item: ITag)
{
    expect(item).to.have.property('name', testTagData.name);
}
