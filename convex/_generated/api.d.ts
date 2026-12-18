/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as analytics from "../analytics.js";
import type * as auth from "../auth.js";
import type * as exerciseLog from "../exerciseLog.js";
import type * as exercisePrefs from "../exercisePrefs.js";
import type * as food from "../food.js";
import type * as http from "../http.js";
import type * as lib from "../lib.js";
import type * as profile from "../profile.js";
import type * as templates from "../templates.js";
import type * as testing from "../testing.js";
import type * as users from "../users.js";
import type * as weight from "../weight.js";
import type * as workouts from "../workouts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  analytics: typeof analytics;
  auth: typeof auth;
  exerciseLog: typeof exerciseLog;
  exercisePrefs: typeof exercisePrefs;
  food: typeof food;
  http: typeof http;
  lib: typeof lib;
  profile: typeof profile;
  templates: typeof templates;
  testing: typeof testing;
  users: typeof users;
  weight: typeof weight;
  workouts: typeof workouts;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
