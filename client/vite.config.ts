import { createRequire } from "node:module";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { isSideEffectFreeFeatureModule } from "./feature-side-effects.mjs";

const require = createRequire(import.meta.url);

// Ports are env-overridable so parallel git worktrees can each run their own
// dev stack (see scripts/worktree.sh). Defaults keep the main checkout on
// 5173 -> 3001. strictPort makes a collision fail loudly instead of silently
// moving to another port while the proxy still targets someone else's API.
const clientPort = Number(process.env.CLIENT_PORT ?? 5173);
const apiPort = Number(process.env.API_PORT ?? 3001);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The browser UMD entry wraps the component in a second default export.
    alias: [{
      find: /^lottie-react$/,
      replacement: require.resolve("lottie-react/build/index.es.js"),
    }, {
      // Both bundled animations use SVG shapes without expressions.
      find: /^lottie-web$/,
      replacement: require.resolve("lottie-web/build/player/lottie_light.js"),
    }],
  },
  optimizeDeps: {
    // Loaded only when a tour starts. Found that late, the dev server would
    // bundle it and reload the page instead of showing the tour.
    include: ["driver.js"],
  },
  build: {
    // Vite 7 raised the default to Baseline Widely Available (Safari 16,
    // Chrome 107). Keep the Vite 6 'modules' targets so the upgrade does not
    // drop browsers that users could load before. cssTarget defaults to this,
    // so the lightningcss minifier lowers media range queries and oklch()
    // colors (hex plus display-p3/lab fallbacks) for the same browsers.
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Claim shared helpers and React first so chat stays lazy.
          groups: [
            { name: "helpers", test: /@oxc-project/, priority: 3 },
            { name: "react-dom", test: /node_modules\/(react|react-dom)\//, priority: 2 },
            { name: "assistant-transport", test: /node_modules\/assistant-(cloud|stream)\//, priority: 1 },
            { name: "assistant-core", test: /node_modules\/@assistant-ui\/core\// },
          ],
        },
      },
      // Lets unused feature UI drop out of the entry chunk. The contract and
      // its guard live in feature-side-effects.mjs.
      treeshake: {
        moduleSideEffects: (id) => !isSideEffectFreeFeatureModule(id),
      },
    },
  },
  server: {
    port: clientPort,
    strictPort: true,
    proxy: {
      "/api": `http://localhost:${apiPort}`,
    },
  },
});
