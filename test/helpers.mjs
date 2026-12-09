import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createServer } from "../dist/server.js";

export async function connect(t, api, confirm) {
  const server = createServer(api);
  const client = new Client({ name: "tool-test", version: "1.0.0" }, {
    capabilities: confirm ? { elicitation: { form: {} } } : {},
  });
  if (confirm) client.setRequestHandler(ElicitRequestSchema, confirm);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  t.after(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, server };
}

export const accept = async () => ({ action: "accept", content: { confirm: true } });
