import config, { frontendPath, version } from "@/config.js";
import { adminRouter, coursesRouter, devicesRouter, leaderboardRouter, usersRouter } from "@/routes/api/index.js";
import authRouter from "@/routes/auth.js";
import fastifyFormbody from "@fastify/formbody";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "fs";
import { resolve, sep } from "path";
import { mongoPlugin } from "./plugins/mongo.js";
import { rateLimitPlugin } from "./plugins/rateLimit.js";
import { securityPlugin } from "./plugins/security.js";
import { sessionPlugin } from "./plugins/session.js";
import { loadGeoIp } from "./utils/geoip.js";

const fastify = Fastify({
	// Only the closest proxy, the rest of X-Forwarded-For can be made up by the client.
	// Not just 1: Fastify trusts nobody when it gets a number
	trustProxy: config.isBehindProxy ? (_address, hop) => hop < 1 : false,
	routerOptions: {
		ignoreTrailingSlash: true,
	},
	logger: { level: config.production ? "error" : "info" },
});

// Plugins
fastify.register(securityPlugin);
fastify.register(rateLimitPlugin);
fastify.register(mongoPlugin);
fastify.register(sessionPlugin);
fastify.register(fastifyFormbody);

// Routers
fastify.register(authRouter);
fastify.register(adminRouter);
fastify.register(coursesRouter);
fastify.register(leaderboardRouter);
fastify.register(usersRouter);
fastify.register(devicesRouter);

if (existsSync(resolve(frontendPath, "index.html"))) {
	const assetsPath = resolve(frontendPath, "assets") + sep;

	fastify.register(fastifyStatic, {
		root: frontendPath,
		setHeaders: (reply, path) => {
			// Vite puts a hash in these names, a changed file gets a new one
			if (path.startsWith(assetsPath)) reply.header("Cache-Control", "public, max-age=31536000, immutable");
		},
	});

	fastify.setNotFoundHandler((req, reply) => {
		if (req.method === "GET" && !req.url.startsWith("/api") && !req.url.startsWith("/auth")) {
			return reply.sendFile("index.html");
		}

		reply.status(404).send({ code: 404, message: "Not found" });
	});
}

await loadGeoIp();

fastify.listen(
	{
		host: config.host,
		port: config.port,
		listenTextResolver: address => `Server v${version} is listening at ${address}`,
	},
	err => {
		if (err) {
			fastify.log.error(err);
			process.exit(1);
		}
	},
);
