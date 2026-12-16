/** Runs before every integration test file: replaces the parts that only work inside Next.js. */

import { vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
