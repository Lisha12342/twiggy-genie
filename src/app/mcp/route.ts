/**
 * MCP endpoint: POST/GET/DELETE /mcp  (Streamable HTTP transport, stateless).
 *
 * Every request must carry "Authorization: Bearer <token>".
 * We look up the user from the token, build an MCP server for that user,
 * and let the official SDK transport handle the JSON-RPC message.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromToken } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const user = await userFromToken(token);
  if (!user) {
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized: send Authorization: Bearer <token>. Get a token from POST /api/eval/token or log in." }, id: null }), {
      status: 401,
      headers: { "content-type": "application/json", "www-authenticate": 'Bearer realm="twiggy"' },
    });
  }

  const server = createTwiggyMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: no server-side session
    enableJsonResponse: true,      // plain JSON responses (simple + serverless friendly)
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, { authInfo: { token: token!, clientId: user.id, scopes: [] } });
  } finally {
    // The JSON response is fully built at this point, so we can clean up.
    void transport.close();
    void server.close();
  }
}

export { handle as GET, handle as POST, handle as DELETE };
