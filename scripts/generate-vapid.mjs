import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const publicJwk = publicKey.export({ format: "jwk" });
const privateJwk = privateKey.export({ format: "jwk" });

const decode = (value) => Buffer.from(value, "base64url");
const encodedPublicKey = Buffer.concat([Buffer.from([4]), decode(publicJwk.x), decode(publicJwk.y)]).toString("base64url");

process.stdout.write(JSON.stringify({ publicKey: encodedPublicKey, privateKey: privateJwk.d }, null, 2));
