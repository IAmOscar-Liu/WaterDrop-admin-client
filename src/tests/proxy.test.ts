// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type { ConfigEnv, UserConfigFnObject } from "vite";
import configuration from "../../vite.config";
const config = configuration as UserConfigFnObject;
const environment = (mode: string): ConfigEnv => ({
  command: "serve",
  mode,
  isSsrBuild: false,
  isPreview: false,
});
describe("Vite API proxy", () => {
  it.each([
    ["development", "local", "http://localhost:4000"],
    ["dev", "dev", "https://dev-api.waterdropping.com"],
    ["stg", "stg", "https://stg-api.waterdropping.com"],
  ])(
    "selects the %s backend while preserving React HMR",
    (mode, label, target) => {
      vi.stubEnv("API_ENV", "");
      vi.stubEnv("API_PROXY_TARGET", "");
      try {
        const result = config(environment(mode));
        expect(result.server?.proxy?.["/api"]).toMatchObject({
          target,
          changeOrigin: true,
          cookieDomainRewrite: "",
        });
        expect(result.define?.__API_ENV__).toBe(JSON.stringify(label));
        expect(result.build?.outDir).toBe(`dist/${label}`);
        expect(result.server?.hmr).not.toBe(false);
        expect(result.plugins).toHaveLength(2);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
  it("allows a custom local port without exposing it in browser request URLs", () => {
    vi.stubEnv("API_ENV", "local");
    vi.stubEnv("API_PROXY_TARGET", "http://localhost:4567");
    try {
      expect(config(environment("dev")).server?.proxy?.["/api"]).toMatchObject({
        target: "http://localhost:4567",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("rejects an unknown environment", () => {
    vi.stubEnv("API_ENV", "unknown");
    try {
      expect(() => config(environment("dev"))).toThrow(
        "API_ENV must be local, dev, or stg",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
