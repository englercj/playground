// TODO: Optimistic locking failure retries!

import CODES from 'http-codes';
import * as restify from 'restify';
import * as bunyan from 'bunyan';
import { InternalServerError, NotFoundError, UnprocessableEntityError } from 'restify-errors';
import { Tag } from '../models/Tag';
import { Playground } from '../models/Playground';
import { ExternalJs } from '../models/ExternalJs';
import { db } from '../lib/db';
import { HttpError } from '../lib/HttpError';
import { ITag, IExternalJs } from '../../../shared/types';
import { purgeCacheForUrls } from '../lib/cloudflare';

export function setupRoutes(app: restify.Server)
{
    /**
     * GET /playgrounds
     *
     * Searches for playgrounds that match the given query.
     *
     * 200: The stored playground data.
     * 404: No data found for the given query.
     * 422: Invalid query given for searching.
     * 500: Server error, some error happened when trying to load the playgrounds.
     */
    app.get('/api/playgrounds', async (req, res) =>
    {
        const { q } = req.params;

        if (!q)
        {
            throw new UnprocessableEntityError('Failed to search playgrounds, query param is empty.');
        }

        const values = await Playground.search(q);
        if (!values || !values.length)
        {
            throw new NotFoundError('No playgrounds found during search.');
        }

        req.log.debug(`Loaded ${values.length} playgrounds by searching.`);
        res.json(CODES.OK, values);
    });

    /**
     * GET /playground/:slug
     *
     * Gets the data for a stored playground.
     *
     * 200: The stored playground data.
     * 404: No data found for the given slug.
     * 500: Server error, some error happened when trying to load the playground.
     */
    app.get('/api/playground/:slug', async (req, res) =>
    {
        const { slug } = req.params;

        const value = await Playground.findOne({ where: { slug }, include: [Tag, ExternalJs] });
        if (!value)
        {
            throw new NotFoundError(`No playground found with slug: ${slug}`);
        }

        req.log.debug(`Loaded playground using slug: ${slug}`);
        res.json(CODES.OK, value);
    });

    /**
     * POST /playground
     *
     * Creates a new playground.
     *
     * 201: New playground created, link can be found in Link header.
     * 422: New playground is invalid, there are validation errors with the sent data.
     * 500: Server error, some error happened when trying to save the playground.
     */
    app.post('/api/playground', async (req, res) =>
    {
        const { name, description, contents, author, pixiVersion, isPublic, autoUpdate } = req.body;
        const tagsData: ITag[] = req.body.tags || [];
        const externaljsData: IExternalJs[] = req.body.externaljs || [];

        if (!contents || contents.length > 16777214
            || !pixiVersion || pixiVersion.length > 1023)
        {
            throw new UnprocessableEntityError('Invalid params: "contents" or "pixiVersion" is invalid.');
        }

        await db.transaction(async (transaction) =>
        {
            const value = await Playground.create(
                { name, description, contents, author, pixiVersion, isPublic, autoUpdate },
                { transaction });

            await prepareExternaljs(value, transaction, externaljsData);

            req.log.debug(`Created a new playground: ${value.slug}`);

            if (tagsData.length)
            {
                const tags = prepareTags(req.log, tagsData);
                await value.$set('tags', tags, { transaction });
            }

            const fullObj = await Playground.findByPk(value.id, {
                include: [Tag, ExternalJs],
                transaction,
            });

            res.json(CODES.CREATED, fullObj);
        });
    });

    /**
     * PUT /playground/:slug
     *
     * Updates a playground with a new version.
     *
     * 201: New playground version created, link can be found in Link header.
     * 422: New playground version is invalid, there are validation errors with the sent data.
     * 500: Server error, some error happened when trying to save the playground version.
     */
    app.put('/api/playground/:slug', async (req, res) =>
    {
        const { slug } = req.params;
        const { id, name, description, contents, author, pixiVersion, isPublic, autoUpdate } = req.body;
        const tagsData: ITag[] = req.body.tags || [];
        const externaljsData: IExternalJs[] = req.body.externaljs || [];

        if (!slug || slug.length !== 21
            || !contents || contents.length > 16777214
            || !pixiVersion || pixiVersion.length > 1023)
        {
            throw new UnprocessableEntityError('Invalid params: "slug", "contents", or "pixiVersion" is invalid.');
        }

        await db.transaction(async (transaction) =>
        {
            const value = await Playground.findByPk(id, { transaction });
            if (!value)
            {
                throw new NotFoundError(`No playground found with id: ${id}`);
            }

            await value.update(
                { name, description, contents, author, pixiVersion, isPublic, autoUpdate, versionsCount: value.versionsCount + 1 },
                { transaction });

            await ExternalJs.destroy({
                where: { playgroundId: value.id },
                transaction,
            });

            await prepareExternaljs(value, transaction, externaljsData);

            if (value.slug !== slug)
            {
                throw new InternalServerError(`Playground found with id: ${id}, but has mismatched slug. Expected '${slug}', but got '${value.slug}'.`);
            }

            req.log.debug(`Updated playground with slug: ${slug}, added version: ${value.versionsCount}`);

            if (tagsData.length)
            {
                const tags = prepareTags(req.log, tagsData);
                await value.$set('tags', tags, { transaction });
            }

            const fullObj = await Playground.findByPk(value.id, {
                include: [Tag, ExternalJs],
                transaction,
            });

            await purgeCacheForUrls(req.log, [
                `https://pixiplayground.com/api/playground/${slug}`,
                `https://www.pixiplayground.com/api/playground/${slug}`,
            ]);

            res.json(CODES.OK, fullObj);
        });
    });
};

function prepareTags(log: bunyan, tagsData: ITag[]): Tag[]
{
    const tags: Tag[] = [];

    for (let i = 0; i < tagsData.length; ++i)
    {
        if (tagsData[i] && typeof tagsData[i].id === 'number')
        {
            tags.push(new Tag({ id: tagsData[i].id }));
        }
        else
        {
            log.info(`Invalid tag listed in create, skipping. Tag: ${JSON.stringify(tagsData[i])}`);
        }
    }

    return tags;
}

function prepareExternaljs(value: Playground, t: any, externaljsData: IExternalJs[])
{
    const externaljsTasks = [];

    for (let i = 0; i < externaljsData.length; ++i)
    {
        if (!externaljsData[i])
            continue;

        let url = externaljsData[i].url;

        if (!url || typeof url !== 'string')
            continue;

        url = url.trim();

        if (!url || url.length > 1023)
            continue;

        externaljsTasks.push(value.$create(
            'externalj', // Sequelize removes the 's' of 'externaljs'
            { url },
            { transaction: t }));
    }

    return Promise.all(externaljsTasks);
}
