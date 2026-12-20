import type { PrivateKey, PublicKey } from "openpgp";
import {
  check,
  limit,
  TYPES,
  type Content,
  type Post,
  type Profile,
  type Thread,
  type View,
} from "./model.ts";

export type Identity = { privateKey: PrivateKey; pub: string };
export type Keys = {
  recipients: PublicKey[];
  lookup: Record<string, PublicKey>;
};
const pgp = () => import("openpgp");
const encoder = new TextEncoder();
export function b64(bytes: Uint8Array) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 16384)
    result += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(result);
}
function un64(s: string) {
  return Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
}
export async function digest(bytes: Uint8Array) {
  return b64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
    ),
  );
}
export async function generate(name: string): Promise<Identity> {
  const lib = await pgp();
  const { privateKey } = await lib.generateKey({
    type: "ecc",
    curve: "curve25519Legacy",
    format: "object",
    userIDs: [{ name: "Rubaru " + name }],
  });
  return { privateKey, pub: privateKey.toPublic().armor() };
}
export async function restore(raw: string, pass?: string): Promise<Identity> {
  const lib = await pgp();
  let privateKey = await lib.readPrivateKey({ armoredKey: raw });
  if (!privateKey.isDecrypted())
    privateKey = await lib.decryptKey({ privateKey, passphrase: pass || "" });
  await privateKey.verifyPrimaryKey();
  return { privateKey, pub: privateKey.toPublic().armor() };
}
export async function backup(key: Identity, pass: string) {
  check(pass.length >= 12, "Use at least 12 characters");
  return (
    await (
      await pgp()
    ).encryptKey({ privateKey: key.privateKey, passphrase: pass })
  ).armor();
}
export async function keysFor(people: Profile[]): Promise<Keys> {
  const lib = await pgp();
  const recipients = await Promise.all(
    people.map(async (p) => {
      const k = await lib.readKey({ armoredKey: p.pub });
      check(
        !k.isPrivate() && k.getUserIDs()[0] === "Rubaru " + p.id,
        "The contact key does not match this Chat ID",
      );
      await k.verifyPrimaryKey();
      return k;
    }),
  );
  return {
    recipients,
    lookup: Object.fromEntries(people.map((p, i) => [p.id, recipients[i]])),
  };
}
export function context(
  t: Thread,
  author: string,
  nonce: string,
  edited: boolean,
) {
  return JSON.stringify([
    "rubaru-v2",
    t.id,
    t.people.slice().sort(),
    author,
    nonce,
    edited,
  ]);
}
async function encrypt(data: Uint8Array, me: Identity, keys: Keys) {
  const lib = await pgp();
  const cipher = await lib.encrypt({
    message: await lib.createMessage({ binary: new Uint8Array(data) }),
    signingKeys: me.privateKey,
    encryptionKeys: keys.recipients,
    format: "binary",
  });
  return new Uint8Array(cipher);
}
async function decrypt(
  cipher: Uint8Array,
  me: Identity,
  author: PublicKey,
  max: number,
) {
  const lib = await pgp();
  check(author && cipher.length <= max + 16384);
  const { data, signatures } = await lib.decrypt({
    message: await lib.readMessage({ binaryMessage: new Uint8Array(cipher) }),
    decryptionKeys: me.privateKey,
    verificationKeys: author,
    expectSigned: true,
    format: "binary",
    config: { maxDecompressedMessageSize: max },
  });
  check(signatures.length === 1 && data.length <= max);
  await signatures[0].verified;
  return new Uint8Array(data);
}
export async function seal(
  t: Thread,
  from: string,
  nonce: string,
  edited: boolean,
  body: string,
  me: Identity,
  keys: Keys,
  attachment?: Blob,
) {
  check(
    body.length <= 1000 && (body.trim() || attachment),
    "Type a message or choose a file",
  );
  check(
    t.people.length === keys.recipients.length &&
      t.people.every((id) => !!keys.lookup[id]) &&
      keys.lookup[from].getFingerprint() === me.privateKey.getFingerprint(),
    "A participant key is missing or changed.",
  );
  const content: Content = { kind: "text", text: body.trim() };
  let file: Blob | undefined;
  if (attachment) {
    const mime = attachment.type.split(";")[0];
    check(
      Object.hasOwn(TYPES, mime) &&
        attachment.size > 0 &&
        attachment.size <= limit,
      "Choose a supported file up to 4 MB.",
    );
    const cipher = await encrypt(
      new Uint8Array(await attachment.arrayBuffer()),
      me,
      keys,
    );
    content.kind = TYPES[mime];
    content.mime = mime;
    content.hash = await digest(cipher);
    file = new Blob([cipher], { type: "application/octet-stream" });
  }
  const clear = encoder.encode(
    JSON.stringify({ ctx: context(t, from, nonce, edited), content }),
  );
  const box = b64(await encrypt(clear, me, keys));
  return { box, file, content };
}
export async function openPost(
  t: Thread,
  p: Post,
  me: Identity,
  keys: Keys,
): Promise<View> {
  if (p.gone) return { ...p, kind: "text", text: "Message deleted" };
  check(p.thread === t.id && t.people.includes(p.author));
  const data = await decrypt(un64(p.box), me, keys.lookup[p.author], 7500);
  const { ctx, content: c } = JSON.parse(new TextDecoder().decode(data));
  check(
    ctx === context(t, p.author, p.nonce, p.edited),
    "Message context mismatch",
  );
  check(typeof c.text === "string" && c.text.length <= 1000);
  check(
    c.kind === "text" ||
      (Object.hasOwn(TYPES, c.mime) &&
        TYPES[c.mime] === c.kind &&
        typeof c.hash === "string"),
  );
  return { ...p, text: c.text, kind: c.kind, mime: c.mime, hash: c.hash };
}
export async function openMedia(p: View, blob: Blob, me: Identity, keys: Keys) {
  check(
    blob.size <= limit + 16384 &&
      p.mime &&
      Object.hasOwn(TYPES, p.mime) &&
      TYPES[p.mime] === p.kind,
  );
  const encrypted = new Uint8Array(await blob.arrayBuffer());
  check(p.hash === (await digest(encrypted)), "Attachment verification failed");
  return new Blob(
    [await decrypt(encrypted, me, keys.lookup[p.author], limit)],
    { type: p.mime },
  );
}
