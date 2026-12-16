import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const result = await build({
  stdin: {
    contents:
      "import {createRoot} from 'react-dom/client';import {Preview} from './app/demo';import './app/style.css';createRoot(document.querySelector('#root')).render(<Preview/>);",
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  loader: { ".woff2": "dataurl" },
  bundle: true,
  write: false,
  minify: true,
  outfile: "preview.js",
  define: { "process.env.NODE_ENV": '"production"' },
  jsx: "automatic",
});
const asset = (ext) =>
  result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const svg =
  "data:image/svg+xml;base64," +
  readFileSync("public/kit.svg").toString("base64");
const licenses = ["dm-sans", "fraunces"]
  .map((f) => readFileSync("docs/licenses/" + f + ".txt", "utf8"))
  .join("\n");
const js = asset(".js")
  .replaceAll("/kit.svg", svg)
  .replaceAll("</script", "<\\/script");
writeFileSync(
  "LendLoop-Demo-v7.1-rc2.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LendLoop | Local demo</title><style>' +
    asset(".css") +
    '</style><div id="root"></div><script>' +
    js +
    '</script><template id="font-licenses">' +
    licenses.replaceAll("<", "&lt;") +
    "</template></html>",
);
