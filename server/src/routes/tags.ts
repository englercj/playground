// TODO: Optimistic locking failure retries!

import * as CODES from 'http-codes';
import * as restify from 'restify';
import { Op } from 'sequelize';
import { Tag } from '../models/Tag';
import { db } from '../lib/db';
import { purgeCacheForUrls } from '../lib/cloudflare';
import { NotFoundError, UnprocessableEntityError } from 'restify-errors';

export function setupRoutes(app: restify.Server)
{
    /**
     * GET /tags
     *
     * Searches for tags that match the given query.
     *
     * 200: The stored tag data.
     * 404: No data found for the given query.
     * 422: No query given for searching.
     * 500: Server error, some error happened when trying to load the tags.
     */
    app.get('/api/tags', async (req, res) =>
    {
        const { q } = req.params;

        if (!q)
        {
            throw new UnprocessableEntityError('Failed to search tags, query param is empty.');
        }

        const search = `%${q}%`;

        const values = await Tag.findAll({ where: { name: { [Op.like]: search } } });
        if (!values || !values.length)
        {
            throw new NotFoundError('No tags found during search.');
        }

        req.log.debug(`Loaded ${values.length} tags by searching.`);
        res.json(CODES.OK, values);
    });

    /**
     * GET /tag/:id
     *
     * Gets the data for a stored tag.
     *
     * 200: The stored tag data.
     * 404: No data found for the given slug.
     * 500: Server error, some error happened when trying to load the tag.
     */
    app.get('/api/tag/:id', async (req, res) =>
    {
        const { id } = req.params;

        const value = await Tag.findByPk(id);
        if (!value)
        {
            throw new NotFoundError(`No tag found with id: ${id}`);
        }

        req.log.debug(`Loaded tag using id: ${id}`);
        res.json(CODES.OK, value);
    });

    /**
     * POST /tag
     *
     * Creates a new tag.
     *
     * 201: New tag created, link can be found in Link header.
     * 422: New tag is invalid, there are validation errors with the sent data.
     * 500: Server error, some error happened when trying to save the tag.
     */
    app.post('/api/tag', async (req, res) =>
    {
        let { name } = req.body;

        if (name)
            name = name.trim();

        if (!name || name.length > 255)
        {
            throw new UnprocessableEntityError('Invalid param: "name" is invalid.');
        }

        await db.transaction(async (transaction) =>
        {
            const value = await Tag.create({ name }, { transaction });
            req.log.debug(`Created a new tag: ${value.id}`);
            res.json(CODES.CREATED, value);
        });
    });

    /**
     * PUT /tag/:id
     *
     * Updates a tag with new data.
     *
     * 201: Tag updated, link can be found in Link header.
     * 422: New tag data is invalid, there are validation errors with the sent data.
     * 500: Server error, some error happened when trying to save the tag.
     */
    app.put('/api/tag/:id', async (req, res) =>
    {
        const { id } = req.params;
        let { name } = req.body;

        if (name)
            name = name.trim();

        if (!name || name.length > 255)
        {
            throw new UnprocessableEntityError('Invalid param: "name" is invalid.');
        }

        await db.transaction(async (transaction)=>
        {
            const value = await Tag.findByPk(id, { transaction });
            if (!value)
            {
                throw new NotFoundError(`No tag found with id: ${id}.`);
            }

            await value.update({ name }, { transaction });

            req.log.debug(`Updated tag with id ${id} to use name: ${name}.`);

            await purgeCacheForUrls(req.log, [
                `https://pixiplayground.com/api/tag/${id}`,
                `https://www.pixiplayground.com/api/tag/${id}`,
            ]);
            res.json(CODES.OK, value);
        });
    });
}
