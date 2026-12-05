import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";

// Configured for per-project GitHub Pages at https://rrainey.github.io/napoleonic/
// If later published at a root domain (e.g. https://napoleonic.github.io/ or a custom CNAME),
// set `site` to that origin and `base` to "/".
export default defineConfig({
  site: "https://rrainey.github.io",
  base: "/napoleonic",
  trailingSlash: "always",
  integrations: [mdx()],
  markdown: {
    shikiConfig: {
      theme: "github-light",
      wrap: true,
    },
  },
});
