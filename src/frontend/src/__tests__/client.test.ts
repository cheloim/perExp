import { describe, it, expect, beforeEach } from "vitest";
import { clearToken, getStoredToken, storeToken } from "../api/client";

// Test the API client utility functions (pure logic, no HTTP)

describe("API Client utilities", () => {
  beforeEach(() => {
    clearToken();
    localStorage.clear();
  });

  it("stores and retrieves the access token in memory only", () => {
    storeToken("test-token-123");
    expect(getStoredToken()).toBe("test-token-123");
    expect(localStorage.getItem("auth_token")).toBeNull();
  });

  it("clears token", () => {
    storeToken("test-token");
    clearToken();
    expect(getStoredToken()).toBeNull();
  });

  it("returns null when no token stored", () => {
    expect(getStoredToken()).toBeNull();
  });
});

describe("Query parameter building", () => {
  function buildParams(
    params?: Record<string, string | number | boolean | undefined | null>,
  ): string {
    if (!params) return "";
    const entries = Object.entries(params).filter(
      ([, v]) => v !== undefined && v !== null && v !== "",
    );
    if (entries.length === 0) return "";
    return "?" + entries.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
  }

  it("builds simple params", () => {
    expect(buildParams({ page: 1, limit: 10 })).toBe("?page=1&limit=10");
  });

  it("skips undefined values", () => {
    expect(buildParams({ page: 1, filter: undefined })).toBe("?page=1");
  });

  it("skips null values", () => {
    expect(buildParams({ page: 1, filter: null })).toBe("?page=1");
  });

  it("skips empty string values", () => {
    expect(buildParams({ page: 1, search: "" })).toBe("?page=1");
  });

  it("returns empty string for no params", () => {
    expect(buildParams()).toBe("");
    expect(buildParams({})).toBe("");
  });

  it("encodes special characters", () => {
    expect(buildParams({ q: "hello world" })).toBe("?q=hello%20world");
  });

  it("handles boolean values", () => {
    expect(buildParams({ active: true })).toBe("?active=true");
  });
});
