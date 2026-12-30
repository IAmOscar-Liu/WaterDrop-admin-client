import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { Pagination, RefreshButton } from "@/components/list-controls";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

it("jumps within the filtered page count and resets when resizing", async () => {
  const user = userEvent.setup();
  const onPage = vi.fn();
  const onSize = vi.fn();
  render(<Pagination total={81} size={20} page={2} onPage={onPage} onSize={onSize} />);
  const target = screen.getByLabelText("前往頁碼");
  const jump = screen.getByRole("button", { name: "前往" });
  expect(jump).toBeDisabled();
  for (const value of ["0", "1.5", "6"]) {
    await user.clear(target);
    await user.type(target, value + "{Enter}");
    expect(jump).toBeDisabled();
  }
  expect(onPage).not.toHaveBeenCalled();
  await user.clear(target);
  await user.type(target, "5{Enter}");
  expect(onPage).toHaveBeenCalledWith(5);
  expect(jump).toBeEnabled();
  const trigger = screen.getByRole("combobox", { name: "每頁筆數" });
  // jsdom lacks the scroll API used by Radix when focusing an option.
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  trigger.focus();
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("option", { name: "50 筆" }));
  expect(onSize).toHaveBeenCalledWith(50);
  expect(onPage).toHaveBeenLastCalledWith(1);
});

it("refreshes both header and list data", async () => {
  const queries = [0, 1].map(() => ({ isFetching: false, refetch: vi.fn(async () => null) }));
  render(<RefreshButton queries={queries} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "重新整理" }));
  queries.forEach(q => expect(q.refetch).toHaveBeenCalledTimes(1));
});
