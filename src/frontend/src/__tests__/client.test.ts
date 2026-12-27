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
