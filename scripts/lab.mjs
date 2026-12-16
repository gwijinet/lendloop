import { createServer } from "node:http";
import { build } from "esbuild";
export async function serve(issue) {
  const host = "127.0.0.1:34612";
  const bundle = await build({
    entryPoints: ["scripts/lab.tsx"],
    bundle: true,
    write: false,
    outfile: "lab.js",
    loader: { ".woff2": "dataurl" },
    minify: true,
    jsx: "automatic",
  });
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (req.headers.host !== host || req.method !== "GET") {
      res.writeHead(403);
      return res.end();
    }
    const path = new URL(req.url, "http://" + host).pathname;
    if (
      path === "/token" &&
      ["alex", "maya", "operator", "sam"].includes(req.headers["x-lab-user"])
    ) {
      res.setHeader("Content-Type", "text/plain");
      return res.end(issue(req.headers["x-lab-user"]));
    }
    if (path === "/") {
      res.setHeader("Content-Type", "text/html");
      return res.end(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LendLoop local lab</title><link rel="stylesheet" href="/lab.css"><div id="root"></div><script src="/lab.js"></script></html>',
      );
    }
    if (path === "/lab.js" || path === "/lab.css") {
      res.setHeader(
        "Content-Type",
        path.endsWith("css") ? "text/css" : "application/javascript",
      );
      return res.end(
        bundle.outputFiles.find((f) => f.path.endsWith(path)).contents,
      );
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(34612, "127.0.0.1", () =>
      console.log(
        "Open http://" + host + " in two tabs. Ctrl+C clears this lab.",
      ),
    );
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => server.close(resolve));
  });
}
