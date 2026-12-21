/**
 * Compatibility barrel for the API layer.
 *
 * The shared Axios instance, token storage and auth interceptors live in
 * `./http`; each domain has its own module. Existing consumers can keep
 * importing from `api/client`, while new code should import from the domain
 * module it needs.
 */
export * from "./http";
export * from "./capture";
export * from "./auth";
export * from "./taxonomy";
export * from "./recurring";
export * from "./budgets";
export * from "./expenses";
export * from "./reports";
export * from "./dashboard";
export * from "./analysis";
export * from "./investments";
export * from "./settings";
export * from "./notifications";
export * from "./groups";
export * from "./accounts";
export * from "./imports";
export * from "./admin";
