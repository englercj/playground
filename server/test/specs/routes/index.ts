import * as CODES from 'http-codes';
import { suite, test } from 'vitest';
import { request } from '../../fixtures/server';

suite('Read Routes', () =>
{
    test('GET health API should return 200', async () =>
    {
        return request.get('/api/health')
            .expect(CODES.OK);
    });
});
