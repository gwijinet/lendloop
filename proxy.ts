import { currentMode } from "./app/runtime";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
export default currentMode() === "live"
  ? clerkMiddleware()
  : () => NextResponse.next();
export const config = { matcher: ["/"] };
