import { createCallCenterMcpHttpHandler } from "@/lib/mcp/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Digital Construct Call Center MCP server (Streamable HTTP, stateless). See mintlify/ai/mcp.mdx.
const handler = createCallCenterMcpHttpHandler();

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
