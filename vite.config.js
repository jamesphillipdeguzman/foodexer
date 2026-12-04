import { defineConfig, loadEnv } from "vite";
import { resolve } from "path";
import { pathToFileURL } from "url";

function readJsonBody(req) {
  return new Promise((resolveBody) => {
    if (req.method === "GET" || req.method === "HEAD") {
      return resolveBody(undefined);
    }
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch {
        resolveBody({});
      }
    });
  });
}

function localApiDevPlugin() {
  return {
    name: "foodexer-local-api",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      for (const key of [
        "DATABASE_URL",
        "AUTH_JWT_SECRET",
        "ADMIN_API_SECRET",
        "EXERCISE_MEDIA_BASE_URL",
        "FOODEXER_API_KEY",
      ]) {
        if (env[key] && !process.env[key]) {
          process.env[key] = env[key];
        }
      }

      const routes = {
        "/api/auth": "./api/auth.js",
        "/api/logs": "./api/logs.js",
        "/api/exercise": "./api/exercise.js",
        "/api/food": "./api/food.js",
        "/api/food/search": "./api/food/search.js",
        "/api/food/recipe": "./api/food/recipe.js",
        "/api/exercise/bodypart": "./api/exercise/bodypart.js",
      };

      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url || "/", "http://localhost");
        const modulePath = routes[urlObj.pathname];
        if (!modulePath) {
          return next();
        }

        try {
          const fileUrl = pathToFileURL(resolve(__dirname, modulePath)).href;
          const { default: handler } = await import(`${fileUrl}?t=${Date.now()}`);
          const query = Object.fromEntries(urlObj.searchParams.entries());
          const body = await readJsonBody(req);
          const wrappedRes = {
            setHeader(k, v) {
              res.setHeader(k, v);
            },
            status(code) {
              res.statusCode = code;
              return wrappedRes;
            },
            json(payload) {
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify(payload));
            },
            send(payload) {
              res.end(payload);
            },
          };
          await handler(
            { method: req.method, query, body, headers: req.headers },
            wrappedRes
          );
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: err?.message || "Local API error" }));
        }
      });
    },
  };
}

export default defineConfig({
  root: "src",
  plugins: [localApiDevPlugin()],
  build: {
    outDir: "../dist",
    rollupOptions: {
      input: {
        main: resolve(__dirname, "src/index.html"),
        food: resolve(__dirname, "src/pages/food.html"),
        exercise: resolve(__dirname, "src/pages/exercise.html"),
        about: resolve(__dirname, "src/pages/about.html"),
        attribution: resolve(__dirname, "src/pages/attribution.html"),
        site: resolve(__dirname, "src/pages/site.html"),
      },
    },
  },
  server: {
    root: "src",
    open: true,
  },
  resolve: {
    extensions: [".mjs", ".js", ".ts", ".json"],
    alias: {
      "@js": resolve(__dirname, "src/js"),
    },
  },
});
