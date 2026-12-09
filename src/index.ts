#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createClient } from "./config.js";
import { NOT_LOGGED_IN_MESSAGE } from "./instructions.js";
import { createServer } from "./server.js";

async function main() {
  try {
    const client = createClient();
    if (!client) console.error(NOT_LOGGED_IN_MESSAGE);
    const server = createServer(client);
    const transport = new StdioServerTransport();

    await server.connect(transport);
  } catch (error) {
    if (error instanceof Error) {
      console.error(error.message);
    } else {
      console.error("Unknown error occurred");
    }
    process.exit(1);
  }
}

main();
