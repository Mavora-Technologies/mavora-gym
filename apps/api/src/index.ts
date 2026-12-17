import { createApp } from "./app";
import { env } from "./config/env";
import { pool } from "./db";

const app = createApp();

if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, () => {
    console.log(`Fitness By Mavora API running on http://localhost:${env.PORT}`);
  });

  async function shutdown() {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

export default app;
