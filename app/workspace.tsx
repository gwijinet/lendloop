"use client";
import { Availability } from "./availability";
import { useState, useRef, useEffect } from "react";
import type { FunctionArgs } from "convex/server";
import {
  CalendarDays,
  CheckCircle2,
  ArrowRight,
  LayoutGrid,
  Rows3,
} from "lucide-react";
import { day as today, duration, overdue, conflict, nextSlot } from "./dates";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import {
  Drill,
  Shovel,
  TentTree,
  Hammer,
  ChefHat,
  Package,
  Infinity as Loop,
  Search,
  Plus,
  BadgeCheck,
  X,
  Clock3,
} from "lucide-react";
const board = api.board;
export type Data = FunctionReturnType<typeof board.dashboard>;
type Tool = Data["tools"][number];
type Public = FunctionReturnType<typeof board.publicTools>;
const icons: Record<string, typeof Drill> = {
  "Power tools": Drill,
  "Hand tools": Hammer,
  Garden: Shovel,
  Kitchen: ChefHat,
  Camping: TentTree,
  Other: Package,
};
const format = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
function Header({ children }: { children: React.ReactNode }) {
  return (
    <header>
      <strong>
        <Loop size={37} strokeWidth={3} />
        LendLoop
      </strong>
      {children}
    </header>
  );
}
export function Guest({
  tools,
  action,
}: {
  tools?: Public;
  action: React.ReactNode;
}) {
  return (
    <main>
      <Header>{action}</Header>
      <section className="hero">
        <div>
          <small>Neighborhood tool library</small>
          <h1>
            Borrow what you need.
            <br />
            <em>Share what you have.</em>
          </h1>
          <p>Find a tool nearby for your next project.</p>
          <a href="#catalog">
            Explore tools <ArrowRight size={17} />
          </a>
        </div>
        <img src="/kit.svg" alt="" />
      </section>
      <Catalog tools={tools} />
    </main>
  );
}
function Catalog({
  tools,
  heading = "Available tools",
  render,
}: {
  heading?: string;
  tools?: (Public[number] & { available?: boolean })[];
  render?: (index: number) => React.ReactNode;
}) {
  const [category, set] = useState("All"),
    [q, search] = useState("");
  const [sort, order] = useState("Recent"),
    [free, toggle] = useState(false),
    [compact, layout] = useState(false);
  const clear = () => {
    search("");
    set("All");
    toggle(false);
  };
  const rows = tools
    ?.map((t, i) => ({ ...t, i }))
    .filter(
      (t) =>
        (!free || t.available) &&
        (category === "All" || category === t.category) &&
        t.name.toLowerCase().includes(q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Name" ? a.name.localeCompare(b.name) : a.i - b.i,
    );
  return (
    <section id="catalog">
      <div className="top">
        <h2>
          {heading} <b>{rows?.length}</b>
        </h2>
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Find a tool"
            placeholder="Find a tool"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {q && (
            <button
              className="link"
              aria-label="Clear search"
              onClick={() => search("")}
            >
              <X size={17} />
            </button>
          )}
        </div>
      </div>
      <div className="toolbar">
        <div className="filters">
          {["All", ...Object.keys(icons)].map((c) => (
            <button
              key={c}
              className="chip"
              aria-pressed={category === c}
              onClick={() => set(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="sorting">
          {render && (
            <button
              className="chip"
              aria-pressed={free}
              onClick={() => toggle(!free)}
            >
              Available today
            </button>
          )}
          <select
            aria-label="Order tools"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="Recent">Newest first</option>
            <option value="Name">Name A–Z</option>
          </select>
          <button
            className="link"
            aria-label={compact ? "Grid view" : "List view"}
            onClick={() => layout(!compact)}
          >
            {compact ? <LayoutGrid size={19} /> : <Rows3 size={19} />}
          </button>
        </div>
      </div>
      <div className={compact ? "grid compact" : "grid"}>
        {rows?.map(({ name, category, i }) => {
          const Icon = icons[category] || Package;
          return (
            <article className={render ? "listing" : "public"} key={i}>
              <div className="title">
                <span
                  className={"tile tone" + Object.keys(icons).indexOf(category)}
                >
                  <Icon size={27} />
                </span>
                <div>
                  <h3>{name}</h3>
                  <p>{category}</p>
                </div>
              </div>
              {render?.(i)}
            </article>
          );
        })}
      </div>
      {!rows ? (
        <p>Loading the catalog…</p>
      ) : (
        !rows.length && (
          <div className="empty">
            {tools?.length ? (
              <>
                <p>No tools match these filters.</p>
                <button onClick={clear}>Clear filters</button>
              </>
            ) : heading === "My listings" ? (
              "Select List a tool to share your first item."
            ) : (
              "No listings here yet."
            )}
          </div>
        )
      )}
    </section>
  );
}

export type Actions = {
  retryDelivery?: (
    args: FunctionArgs<typeof board.retryDelivery>,
  ) => Promise<unknown>;
} & {
  [K in "save" | "request" | "decide" | "remove" | "trust"]: (
    args: FunctionArgs<(typeof board)[K]>,
  ) => Promise<unknown>;
};
function DeliverySummary({ data }: { data: Data }) {
  const events = data.loans.flatMap((loan) => loan.activity);
  const failed = events.filter((e) => e.state === "failed").length;
  const queued = events.filter((e) => e.state === "queued").length;
  const settings = data.automation;
  return (
    <section className="delivery" aria-label="Inbox delivery">
      <div>
        <b>Inbox delivery</b>
        <span>{settings ? "Convex" : "Simulated inbox"}</span>
      </div>
      <div role="status">
        {queued} queued · {failed} failed
      </div>
      {settings && (!settings.keyConfigured || !settings.webhookConfigured) && (
        <p role="alert">
          Check Convex settings for{" "}
          {[
            !settings.keyConfigured && "LOOP_SECRET",
            !settings.webhookConfigured && "N8N_NOTIFY_URL",
          ]
            .filter(Boolean)
            .join(" and ")}
          .
        </p>
      )}
      {failed > 0 && (
        <p>
          Choose All statuses and select Retry delivery on the affected loan
          once the cause is resolved.
        </p>
      )}
    </section>
  );
}
export function Workspace({
  data,
  actions,
  profile,
  controls,
}: {
  data: Data;
  actions: Actions;
  profile: React.ReactNode;
  controls?: React.ReactNode;
}) {
  const { save, request, remove, trust, decide } = actions;
  const [start, pick] = useState(""),
    [end, drop] = useState("");
  const [status, filter] = useState("All");
  const [view, setView] = useState("Browse");
  const [editor, edit] = useState<{ tool?: Tool; borrow?: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (editor) modal.current?.showModal();
  }, [editor]);
  function open(value: typeof editor) {
    pick("");
    drop("");
    edit(value);
    fail("");
    tell("");
  }
  async function run(job: () => Promise<unknown>, message: string) {
    if (busy) return;
    fail("");
    tell("");
    setBusy(true);
    try {
      await job();
      edit(null);
      tell(message);
    } catch (e) {
      fail(
        e instanceof ConvexError
          ? String(e.data)
          : "Action failed. Check your connection and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p className="loading">Loading your board…</p>;
  const tools = data.tools.filter((t) => view !== "My listings" || t.mine),
    t = data.tools.find((t) => t._id === editor?.tool?._id) ?? editor?.tool;
  const problem =
    editor?.borrow && t
      ? overdue(t.reserved)
        ? "This tool is overdue. Wait for its return."
        : start && end
          ? end < start
            ? "Return must be on or after pickup."
            : conflict(t.reserved, start, end)
              ? "These dates overlap a booking. Try the next free dates."
              : ""
          : ""
      : "";

  const relevant = data.loans.filter((l) =>
    view === "All loans"
      ? data.admin
      : view === "My requests"
        ? l.outgoing
        : l.incoming,
  );
  const loans = relevant.filter(
    (l) =>
      status === "All" ||
      (status === "Overdue"
        ? l.status === "approved" && l.end < today()
        : l.status === status.toLowerCase()),
  );
  const incoming = data.loans.filter(
    (l) => l.incoming && l.status === "pending",
  ).length;
  const late = data.loans.filter(
    (l) => l.outgoing && l.status === "approved" && l.end < today(),
  ).length;
  const errors = error && <p role="alert">{error}</p>;
  return (
    <main>
      {controls}
      <Header>
        <div className="actions">
          <button onClick={() => open({})}>
            <Plus size={18} />
            List a tool
          </button>
          {profile}
        </div>
      </Header>
      <nav aria-label="Workspace">
        {[
          "Browse",
          "My listings",
          "My requests",
          "Incoming requests",
          ...(data.admin ? ["All loans"] : []),
        ].map((v) => (
          <button
            key={v}
            aria-pressed={view === v}
            className="chip"
            onClick={() => {
              setView(v);
              filter("All");
              open(null);
            }}
          >
            {v}
            {v === "Incoming requests" && incoming > 0 && (
              <b aria-hidden="true">{incoming}</b>
            )}
          </button>
        ))}
      </nav>
      {notice && (
        <div className="success" role="status">
          <CheckCircle2 size={18} />
          {notice}
          <button
            aria-label="Dismiss"
            className="link"
            onClick={() => tell("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {!editor && errors}
      {view === "Browse" && (late > 0 || incoming > 0) && (
        <section className="follow" aria-label="Needs attention">
          {late > 0 && (
            <button
              onClick={() => {
                setView("My requests");
                filter("Overdue");
                open(null);
              }}
            >
              <Clock3 size={17} />
              {late} overdue {late === 1 ? "return" : "returns"}
              <ArrowRight size={16} />
            </button>
          )}
          {incoming > 0 && (
            <button
              onClick={() => {
                setView("Incoming requests");
                filter("Pending");
                open(null);
              }}
            >
              <CalendarDays size={17} />
              {incoming} {incoming === 1 ? "request" : "requests"} awaiting
              approval
              <ArrowRight size={16} />
            </button>
          )}
        </section>
      )}
      {["Browse", "My listings"].includes(view) ? (
        <Catalog
          key={view}
          heading={view === "Browse" ? "Browse tools" : view}
          tools={tools}
          render={(i) => {
            const tool = tools[i];
            return (
              <>
                <div className="meta">
                  <span
                    className={"pill " + (tool.available ? "green" : "amber")}
                  >
                    {tool.available
                      ? "Available today"
                      : overdue(tool.reserved)
                        ? "Overdue"
                        : "Out on loan"}
                  </span>
                  {tool.condition}
                </div>
                {tool.trusted && (
                  <span className="badge">
                    <BadgeCheck size={16} />
                    Trusted Lender
                  </span>
                )}
                <p>{tool.description}</p>
                {tool.reserved.map((r) => (
                  <p key={r.start}>
                    Booked {format(r.start)} – {format(r.end)}
                  </p>
                ))}
                <div className="actions">
                  {tool.mine ? (
                    <button onClick={() => open({ tool })}>Edit</button>
                  ) : (
                    <button
                      disabled={overdue(tool.reserved)}
                      onClick={() => open({ tool, borrow: true })}
                    >
                      Request dates
                    </button>
                  )}
                  {(tool.mine || data.admin) && (
                    <button
                      className="link"
                      disabled={busy}
                      onClick={() =>
                        confirm(
                          "Remove listing and decline pending requests? Existing loans remain.",
                        ) &&
                        run(() => remove({ tool: tool._id }), "Listing removed")
                      }
                    >
                      Remove
                    </button>
                  )}
                  {data.admin && (
                    <button
                      className="link"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => trust({ tool: tool._id, value: !tool.trusted }),
                          "Lender updated",
                        )
                      }
                    >
                      {tool.trusted ? "Revoke trust" : "Trust lender"}
                    </button>
                  )}
                </div>
              </>
            );
          }}
        />
      ) : (
        <>
          <div className="top">
            <h2>
              {view} <b>{loans.length}</b>
            </h2>
            <select
              aria-label="Loan status"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              {[
                "All",
                "Pending",
                "Approved",
                "Overdue",
                "Returned",
                "Declined",
                "Cancelled",
              ].map((x) => (
                <option key={x} value={x}>
                  {x === "All" ? "All statuses" : x}
                </option>
              ))}
            </select>
          </div>
          {data.admin && view === "All loans" && (
            <section className="ops" aria-label="Loan overview">
              {[
                [
                  "Pending requests",
                  relevant.filter((l) => l.status === "pending").length,
                ],
                [
                  "On loan today",
                  relevant.filter(
                    (l) =>
                      l.status === "approved" &&
                      l.start <= today() &&
                      l.end >= today(),
                  ).length,
                ],
                [
                  "Overdue",
                  relevant.filter(
                    (l) => l.status === "approved" && l.end < today(),
                  ).length,
                ],
                [
                  "Returned",
                  relevant.filter((l) => l.status === "returned").length,
                ],
              ].map(([label, n]) => (
                <div key={label}>
                  <strong>{n}</strong>
                  {label}
                </div>
              ))}
            </section>
          )}
          {data.admin && view === "All loans" && (
            <DeliverySummary data={data} />
          )}
          {!loans.length && (
            <p className="empty">
              {status === "All"
                ? "No requests yet."
                : "No matching loans. Choose another status."}
            </p>
          )}
          <div className="grid">
            {loans.map((l) => {
              const act = (
                next: "approved" | "returned" | "declined" | "cancelled",
                label: string,
              ) => (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() => decide({ loan: l.id, next }), "Loan " + next)
                  }
                >
                  {label}
                </button>
              );
              return (
                <article key={l.id}>
                  <small
                    className={
                      "pill " +
                      (l.status === "approved" && l.end < today()
                        ? "red"
                        : l.status === "pending"
                          ? "amber"
                          : "green")
                    }
                  >
                    {l.status === "approved" && l.end < today()
                      ? "Overdue"
                      : l.status}{" "}
                    · #{l.id.slice(-6)}
                  </small>
                  <h3>{l.name}</h3>
                  <p className="when">
                    <CalendarDays size={16} />
                    {format(l.start)} – {format(l.end)}
                  </p>
                  <div className="actions">
                    {l.status === "pending" &&
                      (l.incoming ? (
                        <>
                          {act("approved", "Approve")}
                          {act("declined", "Decline")}
                        </>
                      ) : (
                        l.outgoing && act("cancelled", "Cancel request")
                      ))}
                    {l.incoming &&
                      l.status === "approved" &&
                      act("returned", "Mark returned")}
                  </div>
                  {l.activity.length > 0 && <h4>Recent activity</h4>}
                  {l.activity.map((e) => (
                    <div className="event" key={e.kind}>
                      <Clock3 size={14} />
                      {e.toMe ? "For you · " : ""}
                      {e.kind} · {e.state} ·{" "}
                      {format(new Date(e.at).toISOString())}
                      {data.admin && e.retryId && actions.retryDelivery && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            run(
                              () =>
                                actions.retryDelivery!({ event: e.retryId! }),
                              data.automation
                                ? "Delivery queued"
                                : "Demo notification delivered",
                            )
                          }
                        >
                          Retry delivery
                        </button>
                      )}
                    </div>
                  ))}
                </article>
              );
            })}
          </div>
        </>
      )}
      {editor && (
        <dialog
          ref={modal}
          onCancel={() => open(null)}
          aria-labelledby="heading"
        >
          <div className="top">
            <h2 id="heading">
              {editor.borrow ? t?.name : t ? "Edit listing" : "List a tool"}
            </h2>
            <button
              className="link"
              aria-label="Close"
              onClick={() => open(null)}
            >
              <X />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (problem) return;
              const f = new FormData(e.currentTarget),
                get = (k: string) => String(f.get(k));
              if (editor.borrow && t)
                void run(
                  () =>
                    request({
                      tool: t._id,
                      start: get("start"),
                      end: get("end"),
                    }),
                  "Request sent. Track it in My requests.",
                );
              else
                void run(
                  () =>
                    save({
                      ...(t ? { id: t._id } : {}),
                      name: get("name"),
                      condition: get("condition"),
                      category: get("category"),
                      description: get("description"),
                    }),
                  "Listing saved",
                );
            }}
          >
            {editor.borrow ? (
              <>
                {t && !overdue(t.reserved) && (
                  <Availability
                    ranges={t.reserved}
                    start={start}
                    end={end}
                    onChange={(a, b) => {
                      pick(a);
                      drop(b);
                    }}
                  />
                )}
                {t && !overdue(t.reserved) && (
                  <div className="presets">
                    {[1, 3, 7].map((n) => (
                      <button
                        type="button"
                        className="chip"
                        key={n}
                        onClick={() => {
                          const range = nextSlot(t.reserved, n);
                          pick(range.start);
                          drop(range.end);
                        }}
                      >
                        Next {n} {n === 1 ? "day" : "days"}
                      </button>
                    ))}
                  </div>
                )}
                {t?.reserved.map((r) => (
                  <p key={r.start}>
                    Booked {r.start} – {r.end}
                  </p>
                ))}
                <div className="date-pair">
                  <label>
                    Pick up
                    <input
                      type="date"
                      name="start"
                      value={start}
                      onChange={(e) => pick(e.target.value)}
                      min={today()}
                      required
                    />
                  </label>
                  <label>
                    Return by
                    <input
                      type="date"
                      name="end"
                      value={end}
                      onChange={(e) => drop(e.target.value)}
                      min={start || today()}
                      required
                    />
                  </label>
                </div>
                <div className="hint">
                  Both dates count toward the loan. Dates use UTC.
                </div>
              </>
            ) : (
              <>
                <label>
                  Tool name · public
                  <input
                    name="name"
                    maxLength={60}
                    defaultValue={t?.name}
                    placeholder="e.g. Cordless drill"
                    required
                  />
                </label>
                <label>
                  Category · public
                  <select name="category" defaultValue={t?.category}>
                    {Object.keys(icons).map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Condition
                  <select
                    name="condition"
                    defaultValue={t?.condition || "Good"}
                  >
                    {["Like new", "Good", "Well used"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Description · members only
                  <textarea
                    name="description"
                    maxLength={240}
                    required
                    defaultValue={t?.description}
                    placeholder="Include accessories. Leave out contact details."
                  />
                </label>
              </>
            )}
            {errors}
            {problem ? (
              <p role="alert">{problem}</p>
            ) : (
              editor.borrow &&
              start &&
              end && (
                <p className="summary">
                  {duration(start, end)} {start === end ? "day" : "days"} ·
                  Owner approval required
                </p>
              )
            )}
            <button disabled={busy || !!problem}>
              {busy
                ? "Saving…"
                : editor.borrow
                  ? "Request to borrow"
                  : "Save listing"}
            </button>
          </form>
        </dialog>
      )}
    </main>
  );
}
