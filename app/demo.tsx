"use client";
import { useState } from "react";
import { Guest, Workspace, type Actions, type Data } from "./workspace";
import { ArrowRight, RotateCcw } from "lucide-react";
import type { Id } from "../convex/_generated/dataModel";
import { ConvexError } from "convex/values";
import { conflict, day, offset, overdue } from "./dates";
type Item = Omit<Data["tools"][number], "mine" | "available" | "reserved"> & {
  owner: string;
};
type Loan = Omit<
  Data["loans"][number],
  "incoming" | "outgoing" | "activity"
> & {
  owner: string;
  borrower: string;
  tool: Item["_id"];
  history: {
    at: number;
    kind: string;
    recipient: string;
    failedId?: Id<"events">;
  }[];
};
type Store = { tools: Item[]; loans: Loan[]; trusted: string[] };
function initial(): Store {
  const tools = [
    [
      "Cordless drill",
      "Power tools",
      "Two batteries and a set of wood bits.",
      "Maya",
    ],
    ["Garden spade", "Garden", "Long ash handle and a steel blade.", "Alex"],
    [
      "Camping tent",
      "Camping",
      "Two-person tent with stakes and a rainfly.",
      "Maya",
    ],
    [
      "Stand mixer",
      "Kitchen",
      "Includes a whisk, paddle and dough hook.",
      "Alex",
    ],
    ["Claw hammer", "Hand tools", "Lightweight with a rubber grip.", "Maya"],
    ["Hedge shears", "Garden", "Manual shears for hedges and shrubs.", "Maya"],
    ["Socket set", "Hand tools", "Metric sockets in a carry case.", "Alex"],
    ["Camping stove", "Camping", "Two burners. Bring your own fuel.", "Maya"],
    ["Circular saw", "Power tools", "Corded saw with a guide rail.", "Maya"],
    ["Extension ladder", "Other", "Folds for transport.", "Alex"],
  ].map(([name, category, description, owner], i) => ({
    _id: ("tool" + i) as Id<"tools">,
    name,
    category,
    description,
    owner,
    condition: i % 3 ? "Good" : "Like new",
    trusted: owner === "Maya",
  }));
  const date = day();
  const loans: Loan[] = [1, 2, 9].map((idx, i) => {
    const t = tools[idx],
      status = i === 0 ? "pending" : "approved";
    return {
      tool: t._id,
      name: t.name,
      owner: t.owner,
      borrower: t.owner === "Alex" ? "Maya" : "Alex",
      id: ("sample" + i) as Id<"loans">,
      status,
      start: offset(date, [1, 3, -2][i]),
      end: offset(date, [3, 6, -1][i]),
      history: [
        {
          failedId: i === 0 ? ("demo-retry" as Id<"events">) : undefined,
          kind: status,
          at: Date.now(),
          recipient: i === 0 ? "Alex" : i === 1 ? "Alex" : "Maya",
        },
      ],
    };
  });
  return { tools, loans, trusted: ["Maya"] };
}
function bookings(store: Store, id: Item["_id"]) {
  return store.loans
    .filter((l) => l.tool === id && l.status === "approved")
    .map(({ start, end }) => ({ start, end }));
}
function project(store: Store, who: string): Data {
  const admin = who === "Admin";
  return {
    automation: undefined,
    viewer: who,
    admin,
    tools: store.tools.map((t) => {
      const reserved = bookings(store, t._id);
      return {
        ...t,
        mine: t.owner === who,
        trusted: store.trusted.includes(t.owner),
        reserved,
        available: !reserved.some((r) => r.start <= day()),
      };
    }),
    loans: store.loans
      .filter((l) => admin || l.owner === who || l.borrower === who)
      .map((l) => ({
        ...l,
        incoming: l.owner === who,
        outgoing: l.borrower === who,
        activity: l.history.slice(0, 3).map((e) => ({
          ...e,
          retryId: admin ? e.failedId : undefined,
          state: e.failedId ? ("failed" as const) : ("sent" as const),
          toMe: e.recipient === who,
        })),
      })),
  };
}
// A disposable rehearsal with no network requests or account impersonation.
export function Preview() {
  const [store, set] = useState(initial),
    [who, switchTo] = useState("Guest");
  const data = project(store, who);
  const update = (fn: (s: Store) => void) => {
    const copy = structuredClone(store);
    fn(copy);
    set(copy);
  };
  function change(l: Loan, status: Loan["status"]) {
    l.status = status;
    l.history.unshift({
      at: Date.now(),
      kind: status,
      recipient: status === "cancelled" ? l.owner : l.borrower,
    });
  }
  const actions: Actions = {
    async retryDelivery({ event }) {
      if (who !== "Admin") throw new ConvexError("Admin only");
      update((s) => {
        const activity = s.loans
          .flatMap((l) => l.history)
          .find((e) => e.failedId === event);
        if (activity) {
          delete activity.failedId;
          activity.at = Date.now();
        }
      });
    },
    async save({ id, ...fields }) {
      update((s) => {
        if (!fields.name.trim() || !fields.description.trim())
          throw new ConvexError("Enter a name and description.");
        if (id)
          Object.assign(
            s.tools.find((t) => t._id === id && t.owner === who)!,
            fields,
          );
        else
          s.tools.unshift({
            ...fields,
            _id: String(Date.now()) as Id<"tools">,
            owner: who,
            trusted: false,
          });
      });
    },
    async request({ tool, start, end }) {
      update((s) => {
        const t = s.tools.find((t) => t._id === tool)!;
        const ranges = bookings(s, tool);
        if (
          t.owner === who ||
          start < day() ||
          end < start ||
          overdue(ranges) ||
          conflict(ranges, start, end)
        )
          throw new ConvexError("Choose available dates.");
        if (
          conflict(
            s.loans.filter(
              (l) =>
                l.borrower === who && l.tool === tool && l.status === "pending",
            ),
            start,
            end,
          )
        )
          throw new ConvexError("You already requested these dates.");
        s.loans.unshift({
          tool,
          start,
          end,
          name: t.name,
          owner: t.owner,
          borrower: who,
          status: "pending",
          id: String(Date.now()) as Id<"loans">,
          history: [{ at: Date.now(), kind: "pending", recipient: t.owner }],
        });
      });
    },
    async decide({ loan, next }) {
      update((s) => {
        const l = s.loans.find((l) => l.id === loan)!;
        if (next === "approved") {
          if (
            l.start < day() ||
            conflict(bookings(s, l.tool), l.start, l.end) ||
            overdue(bookings(s, l.tool))
          )
            throw new ConvexError("These dates are unavailable.");
          for (const other of s.loans)
            if (
              other.id !== loan &&
              other.tool === l.tool &&
              other.status === "pending" &&
              conflict([other], l.start, l.end)
            )
              change(other, "declined");
        }
        change(l, next);
      });
    },
    async remove({ tool }) {
      update((s) => {
        s.tools = s.tools.filter((t) => t._id !== tool);
        for (const l of s.loans)
          if (l.tool === tool && l.status === "pending") change(l, "declined");
      });
    },
    async trust({ tool, value }) {
      update((s) => {
        const owner = s.tools.find((t) => t._id === tool)!.owner;
        s.trusted = value
          ? [...s.trusted, owner]
          : s.trusted.filter((x) => x !== owner);
      });
    },
  };
  if (who === "Guest")
    return (
      <Guest
        tools={data.tools
          .filter((t) => t.available)
          .map(({ name, category }) => ({ name, category }))}
        action={
          <button onClick={() => switchTo("Alex")}>
            Try the demo <ArrowRight size={17} />
          </button>
        }
      />
    );
  const controls = (
    <aside>
      <span>Local demo</span>
      <select
        aria-label="Demo profile"
        value={who}
        onChange={(e) => switchTo(e.target.value)}
      >
        {["Alex", "Maya", "Admin", "Guest"].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <button
        className="link"
        onClick={() => {
          set(initial());
          switchTo("Guest");
        }}
      >
        <RotateCcw size={15} />
        Reset
      </button>
      <p>
        {who === "Alex"
          ? "Request the cordless drill, then switch to Maya to approve it."
          : who === "Maya"
            ? "Open Incoming requests to manage loans on your tools."
            : "Open All loans to retry a failed notification and check overdue items."}
      </p>
    </aside>
  );
  return (
    <Workspace
      key={who}
      controls={controls}
      data={data}
      actions={actions}
      profile={
        <span className="avatar" title={who}>
          {who[0]}
        </span>
      }
    />
  );
}
