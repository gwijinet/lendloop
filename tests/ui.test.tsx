// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { Connected } from "../app/board";
const mock = vi.hoisted(() => ({
  submit: vi.fn(async (_input: unknown) => {}),
  mine: false,
  verified: true,
  viewer: "maya",
  session: "one",
  admin: false,
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({
    isSignedIn: true,
    isLoaded: true,
    userId: "maya",
    sessionId: mock.session,
  }),
  UserButton: () => null,
}));
vi.mock("convex/react-clerk", () => ({}));
vi.mock("convex/react", () => ({
  useConvexConnectionState: () => ({
    isWebSocketConnected: true,
    hasInflightRequests: false,
  }),
  useConvexAuth: () => ({ isAuthenticated: mock.verified, isLoading: false }),
  useMutation: () => mock.submit,
  useQuery: (_ref: unknown, args: unknown) =>
    args === "skip"
      ? undefined
      : {
          viewer: mock.viewer,
          admin: mock.admin,
          tools: [
            {
              _id: "tool",
              name: "Saw",
              category: "Hand tools",
              available: true,
              mine: mock.mine,
              reserved: [],
              condition: "Good",
              description: "Clean blade",
            },
          ],
          loans: [
            {
              id: "loan123",
              name: "Tent",
              start: "2035-01-01",
              end: "2035-01-03",
              status: "pending",
              incoming: mock.mine,
              outgoing: !mock.mine,
              activity: [],
            },
          ],
        },
}));
afterEach(() => {
  cleanup();
  mock.submit.mockClear();
  mock.viewer = "maya";
  mock.session = "one";
  mock.verified = true;
  mock.mine = false;
  mock.admin = false;
});
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
it("borrower can submit dates but sees no moderation or approval controls", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  render(<Connected />);
  expect(screen.queryByText("Remove")).toBeNull();
  click("Request dates");
  for (const [field, value] of [
    ["Pick up", "2035-01-01"],
    ["Return by", "2035-01-03"],
  ])
    fireEvent.change(screen.getByLabelText(field), { target: { value } });
  click("Request to borrow");
  await screen.findByRole("status");
  expect(mock.submit).toHaveBeenCalledWith({
    tool: "tool",
    start: "2035-01-01",
    end: "2035-01-03",
  });
  click("My requests");
  expect(screen.queryByText("Approve")).toBeNull();
  expect(screen.getByText("Cancel request")).toBeTruthy();
});
it("lender can approve but cannot self-promote", async () => {
  mock.mine = true;
  render(<Connected />);
  expect(screen.queryByText("Trust lender")).toBeNull();
  expect(screen.queryByText("Request dates")).toBeNull();
  click("Incoming requests");
  click("Approve");
  await screen.findByRole("status");
  expect(mock.submit).toHaveBeenCalledWith({
    loan: "loan123",
    next: "approved",
  });
});
it("admin sees moderation and loan review controls", () => {
  mock.admin = true;
  render(<Connected />);
  expect(screen.getByText("Trust lender")).toBeTruthy();
  expect(screen.getByText("Remove")).toBeTruthy();
  click("All loans");
  expect(screen.getByText("Tent")).toBeTruthy();
});

it("runs a full demo round trip without a live mutation", async () => {
  const { Preview } = await import("../app/demo");
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  render(<Preview />);
  click("Try the demo");
  const { within } = await import("@testing-library/react");
  const drill = () =>
    within(
      screen
        .getByRole("heading", { name: "Cordless drill" })
        .closest("article")!,
    );
  fireEvent.click(drill().getByText("Request dates"));
  click("Next 3 days");
  click("Request to borrow");
  await screen.findByRole("status");
  fireEvent.change(screen.getByLabelText("Demo profile"), {
    target: { value: "Maya" },
  });
  click("Incoming requests");
  click("Approve");
  await screen.findByRole("status");
  fireEvent.click(drill().getByText("Mark returned"));
  await screen.findByText("Loan returned");
  expect(mock.submit).not.toHaveBeenCalled();
});
it("hides cached results belonging to a different identity", () => {
  mock.viewer = "alex";
  render(<Connected />);
  expect(screen.queryByText("Saw")).toBeNull();
  expect(screen.getByText(/Loading your board/)).toBeTruthy();
});
it("resets workspace navigation when the Clerk session changes", () => {
  const view = render(<Connected />);
  click("My requests");
  expect(screen.getByText("Tent")).toBeTruthy();
  mock.session = "two";
  view.rerender(<Connected />);
  expect(screen.queryByText("Tent")).toBeNull();
  expect(screen.getByText("Saw")).toBeTruthy();
});
it("lets the demo admin resolve a failed inbox delivery", async () => {
  const { Preview } = await import("../app/demo");
  render(<Preview />);
  click("Try the demo");
  fireEvent.change(screen.getByLabelText("Demo profile"), {
    target: { value: "Admin" },
  });
  click("All loans");
  expect(screen.getByText(/0 queued · 1 failed/)).toBeTruthy();
  click("Retry delivery");
  expect(await screen.findByText(/0 queued · 0 failed/)).toBeTruthy();
  expect(screen.queryByText("Retry delivery")).toBeNull();
});
it("blocks calendar ranges across another booking and supports a one-day request", async () => {
  const { Availability } = await import("../app/availability");
  const { day, offset } = await import("../app/dates");
  const start = day(),
    booked = offset(start, 2);
  const change = vi.fn();
  const view = render(
    <Availability
      ranges={[{ start: booked, end: booked }]}
      start={start}
      end=""
      onChange={change}
    />,
  );
  const days =
    view.container.querySelectorAll<HTMLButtonElement>(".days button");
  expect(days[1].disabled).toBe(false);
  expect(days[2].disabled).toBe(true);
  expect(days[3].disabled).toBe(true);
  fireEvent.click(days[0]);
  expect(change).toHaveBeenCalledWith(start, start);
  click("Clear dates");
  expect(change).toHaveBeenCalledWith("", "");
  click("Next week");
  expect(
    view.container.querySelectorAll<HTMLButtonElement>(".days button")[0]
      .disabled,
  ).toBe(true);
});
it("withholds member content when Clerk and Convex disagree", () => {
  mock.verified = false;
  render(<Connected />);
  expect(screen.getByRole("alert").textContent).toContain("membership");
  expect(screen.queryByText("Saw")).toBeNull();
  expect(screen.getByText("Retry connection")).toBeTruthy();
});
it("opens just the requests waiting for the owner's decision", () => {
  mock.mine = true;
  render(<Connected />);
  click("1 request awaiting approval");
  expect(
    (screen.getByLabelText("Loan status") as HTMLSelectElement).value,
  ).toBe("Pending");
  expect(screen.getByText("Approve")).toBeTruthy();
});
