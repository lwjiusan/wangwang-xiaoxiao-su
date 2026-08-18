import { readFile, writeFile } from "node:fs/promises";

const publicKey = process.argv[2];
if (!publicKey) throw new Error("Missing VAPID public key");

const configPath = new URL("../wrangler.jsonc", import.meta.url);
const config = JSON.parse(await readFile(configPath, "utf8"));
config.vars = {
  ...(config.vars || {}),
  VAPID_PUBLIC_KEY: publicKey,
  VAPID_SUBJECT: "mailto:wangwang-xiaoxiao@example.com"
};
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
