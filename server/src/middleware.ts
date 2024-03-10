import * as restify from 'restify';
import * as http from 'http';
import * as config from './config';
import corsMiddleware from 'restify-cors-middleware';
import { HttpError } from 'restify-errors';

export function setupMiddleware(app: restify.Server)
{
    const cors = corsMiddleware(config.cors);

    app.pre(cors.preflight);

    app.pre(restify.pre.sanitizePath());

    app.use(cors.actual);

    app.use(restify.plugins.requestLogger());

    app.use(restify.plugins.queryParser({
        mapParams: true,
    }));

    app.use(restify.plugins.jsonBodyParser({
        maxBodySize: 15 * 1024 * 1024, // 15 MB, we use mediumtext for MySQL which is ~16MB max
        mapParams: true,
        overrideParams: false,
    } as any));

    app.use(restify.plugins.throttle({
        burst: 100,
        rate: 50,
        ip: true,
    }));

    app.on('restifyError', (req: restify.Request, res: restify.Response, err: Error, callback: () => void) =>
    {
        req.log.error(err, { url: req.url, params: req.params, query: req.query });

        // Ensure a 500 and generic message is sent to the client for any non-http errors.
        if (!(err instanceof HttpError))
        {
            res.statusCode = 500;

            const message = 'An unexpected error occurred';
            (err as any).toJSON = () => { err.name, message };
            (err as any).toString = () => message;
        }

        callback();
    });
};

const Response = (http as any).ServerResponse;

// Add a links property to the response object
Response.prototype.links = function linkHeaderFormatter(links: { [key: string]: string })
{
    let link = this.getHeader('Link') || '';

    if (link)
        link += ', ';

    const linksStr = Object.keys(links)
        .map((rel) => `<${links[rel]}>; rel="${rel}"`)
        .join(', ');

    return this.setHeader('Link', link + linksStr);
};
