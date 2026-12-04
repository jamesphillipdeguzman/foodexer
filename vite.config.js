import { defineConfig, loadEnv } from "vite";
import { resolve } from "path";
import { pathToFileURL } from "url";

function localApiDevPlugin() {
  return {
    name: "foodexer-local-api",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      if (env.FOODEXER_API_KEY && !process.env.FOODEXER_API_KEY) {
        process.env.FOODEXER_API_KEY = env.FOODEXER_API_KEY;
      }

      const routes = {
        "/api/food/search": "./api/food/search.js",
        "/api/food/recipe": "./api/food/recipe.js",
        "/api/exercise/bodypart": "./api/exercise/bodypart.js",
        "/api/exercise-image": "./api/exercise-image.js",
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
            send(body) {
              res.end(body);
            },
          };
          await handler({ method: req.method, query }, wrappedRes);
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
    outDir: "../dist", // Build output directory
    rollupOptions: {
      // This ensures that .mjs files are resolved properly in the build process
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
    root: "src", // Vite will serve from the src folder
    open: true, // Open the browser automatically
  },
  resolve: {
    extensions: [".mjs", ".js", ".ts", ".json"],
    alias: {
      "@js": resolve(__dirname, "src/js"),
    },
  },
});
