import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { Member } from "../app/member";
import "../app/style.css";
const users = ["alex", "maya", "sam", "operator"];
const user = location.hash.slice(1);
const root = createRoot(document.getElementById("root")!);
window.addEventListener("hashchange", () => location.reload());
if (!users.includes(user)) {
  root.render(
    <main>
      <h1>LendLoop local lab</h1>
      <p>
        Open Alex and Maya in separate tabs. Request Maya’s drill as Alex, then
        approve it in Maya’s inbox.
      </p>
      {users.map((u) => (
        <p key={u}>
          <a href={"#" + u} target="_blank" rel="noopener">
            Open {u} ↗
          </a>
        </p>
      ))}
      <small>Fictional accounts · Data clears when the lab stops</small>
    </main>,
  );
} else {
  const client = new ConvexReactClient("http://127.0.0.1:34610");
  client.setAuth(
    async () => {
      const response = await fetch("/token", {
        headers: { "X-Lab-User": user },
      });
      return response.ok ? response.text() : null;
    },
    (ok) => {
      if (ok)
        root.render(
          <ConvexProvider client={client}>
            <Member userId={user} profile={<a href="/">Lab · {user}</a>} />
          </ConvexProvider>,
        );
      else root.render(<p>Local session unavailable. Reopen the lab.</p>);
    },
  );
}
