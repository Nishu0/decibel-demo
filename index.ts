import "dotenv/config";
import Fastify from "fastify";
import { createBot } from "./src/bot.js";
import { config } from "./src/config.js";

const fastify = Fastify({ logger: true });

fastify.get("/health", async () => ({ status: "ok" }));

async function main() {
  const bot = createBot();

  // Launch bot with polling
  bot.launch();
  console.log("🤖 Telegram bot started (polling)");

  // Graceful shutdown
  process.once("SIGINT", () => bot.stop("SIGINT"));
  process.once("SIGTERM", () => bot.stop("SIGTERM"));

  // Start HTTP server
  await fastify.listen({ port: config.port, host: "0.0.0.0" });
  console.log(`🚀 HTTP server running on port ${config.port}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
