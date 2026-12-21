import { act, renderHook } from "@testing-library/react";

import { type BeforeInstallPromptEvent, promptInstall, useInstallPrompt } from "./install";

function offer() {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as BeforeInstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue({ outcome: "accepted" });
  act(() => void window.dispatchEvent(event));
  return event;
}

describe("useInstallPrompt", () => {
  afterEach(() => act(() => void window.dispatchEvent(new Event("appinstalled"))));

  it("has nothing to offer until the browser offers it", () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current).toBeNull();
  });

  it("keeps the browser's offer and hides its own infobar", () => {
    const { result } = renderHook(() => useInstallPrompt());
    const event = offer();
    expect(result.current).toBe(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("drops the offer once installed", () => {
    const { result } = renderHook(() => useInstallPrompt());
    offer();
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    expect(result.current).toBeNull();
  });

  it("prompts once, then drops the offer", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    const event = offer();
    await act(() => promptInstall(event));
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(result.current).toBeNull();
  });

  it("drops the offer quietly when the browser refuses to prompt", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    const event = offer();
    event.prompt = vi.fn().mockRejectedValue(new DOMException("No user activation", "NotAllowedError"));
    await expect(act(() => promptInstall(event))).resolves.toBeUndefined();
    expect(result.current).toBeNull();
  });
});
