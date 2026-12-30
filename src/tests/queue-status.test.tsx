import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { expect, it } from "vitest";
import { useQueueStatus } from "@/lib/use-queue-status";

function Queue() {
  const [status, select] = useQueueStatus(
    { pending: "待我處理", processing: "付款處理中", completed: "已完成" },
    "pending",
    "processing",
  );
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output>
        {status}
        {location.search}
      </output>
      <button onClick={() => select("completed")}>結案</button>
      <button onClick={() => navigate(-1)}>返回</button>
    </>
  );
}

it.each(["", "&status=invalid", "&status=processing"])(
  "normalizes status and respects history %s",
  async (suffix) => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/?seller=test" + suffix]}>
        <Queue />
      </MemoryRouter>,
    );
    const initial = "pending?seller=test&status=pending";
    await screen.findByText(initial);
    await user.click(screen.getByText("結案"));
    await screen.findByText("completed?seller=test&status=completed");
    await user.click(screen.getByText("返回"));
    await screen.findByText(initial);
  },
);
