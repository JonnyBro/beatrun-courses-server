import fastifyRateLimit from "@fastify/rate-limit";
import { FastifyInstance } from "fastify";
import fastifyPlugin from "fastify-plugin";

/** Per IP. The website's own files aren't limited, only the API and the Steam login */
export const rateLimitPlugin = fastifyPlugin(async (fastify: FastifyInstance) => {
	await fastify.register(fastifyRateLimit, {
		global: true,
		max: 300,
		timeWindow: "1 minute",
		// The matched route and not req.url: the router decodes the path, so /%61pi/... is /api/... too
		allowList: req => !/^\/(api|auth)(\/|$)/.test(req.routeOptions.url ?? ""),
		errorResponseBuilder: (_req, context) => ({
			statusCode: 429,
			code: 429,
			message: `Too many requests, try again in ${context.after}`,
		}),
	});
});

const perMinute = (max: number) => ({ rateLimit: { max, timeWindow: "1 minute" } });

/** Route `config` for the endpoints that are expensive or can be abused, replaces the global limit there */
export const limits = {
	upload: perMinute(10),
	records: perMinute(30),
	download: perMinute(60),
	key: perMinute(20),
	// The game polls every 5 seconds while the player confirms the code
	poll: perMinute(30),
	auth: perMinute(20),
};
