// Offline integration test for Rubaru. All Google, network and credential storage operations are fakes.
import assert from "node:assert/strict";
import { chat } from "./worker/chat.ts";
import {
  generate,
  keysFor,
  seal,
  openPost,
  openMedia,
  backup,
  restore,
} from "./lib/rubaru/secure.ts";
import { createHash, randomBytes } from "node:crypto";
const origin = "https://rubaru.example";
const identities = ["alice", "bob", "carol", "dani"];
const env = {
  RUBARU_VAULT: randomBytes(32).toString("base64"),
  RUBARU_OWNER: createHash("sha256").update("alice@example.org").digest("hex"),
  GRANTS: {
    async put(k, v) {
      this.value = v;
    },
    async get(k) {
      return this.value ? { etag: "test", text: async () => this.value } : null;
    },
  },
};
function headers(name) {
  return {
    "oai-authenticated-user-id": name,
    "oai-authenticated-user-email": name + "@example.org",
    origin,
  };
}
const ids = {};
async function request(name, input, attachment, extra = {}) {
  const h = headers(name);
  let body = JSON.stringify({ ...input, account: ids[name] });
  if (attachment) {
    const fd = new FormData();
    fd.set("json", body);
    fd.set("file", attachment);
    body = fd;
  } else h["content-type"] = "application/json";
  return chat(
    new Request(origin + "/rubaru-api", {
      headers: { ...h, ...extra },
      method: "POST",
      body,
    }),
    env,
  );
}
async function api(name, input, file) {
  const res = await request(name, input, file);
  if (!res.ok)
    throw Error(
      input.op + " returned " + res.status + " " + (await res.text()),
    );
  return input.op === "media" ? res.blob() : res.json();
}
const store = new Map();
let timestamp = Date.now() - 120000;
const json = (x, status = 200) => Response.json(x, { status });
const meta = (f) => {
  const { bin, ...all } = f;
  return all;
};
global.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin === "https://oauth2.googleapis.com") {
    assert.equal(
      init.body.get("client_id"),
      "12345678.apps.googleusercontent.com",
    );
    assert.equal(init.body.get("client_secret"), "pretend-example");
    return json({
      access_token: "test-access",
      refresh_token: "fake-refresh",
      expires_in: 3600,
    });
  }
  assert.equal(u.origin, "https://www.googleapis.com");
  assert.equal(init.headers.get("authorization"), "Bearer test-access");
  if (u.pathname.endsWith("/about"))
    return json({ user: { permissionId: "test-user" } });
  const id = u.pathname.split("/").at(-1);
  if (init.method === "POST" || init.method === "PATCH") {
    let data, bin;
    if (init.body instanceof Blob) {
      const sep = "--" + init.headers.get("content-type").split("boundary=")[1];
      const parts = Buffer.from(await init.body.arrayBuffer())
        .toString("latin1")
        .split(sep);
      data = JSON.parse(
        Buffer.from(
          parts[1].split("\r\n\r\n")[1].slice(0, -2),
          "latin1",
        ).toString("utf8"),
      );
      bin = Buffer.from(
        parts[2].slice(parts[2].indexOf("\r\n\r\n") + 4, -2),
        "latin1",
      );
    } else data = JSON.parse(init.body);
    const f =
      init.method === "PATCH"
        ? store.get(id)
        : {
            id: crypto.randomUUID(),
            createdTime: new Date(++timestamp).toISOString(),
            trashed: false,
          };
    if (!f) return json({}, 404);
    data.appProperties = { ...f.appProperties, ...data.appProperties };
    Object.assign(f, data, { modifiedTime: new Date().toISOString() });
    if(f.mimeType==="application/vnd.google-apps.folder"){f.capabilities={canAddChildren:true};f.shared=false;}
    if (bin) f.bin = bin;
    store.set(f.id, f);
    return json(meta(f));
  }
  if (id === "files") {
    const q = u.searchParams.get("q");
    const matches = Array.from(
      q.matchAll(/key='([^']+)' and value='([^']+)'/g),
      (m) => m.slice(1),
    );
    const users = matches.filter((m) => m[0] === "uid").map((m) => m[1]);
    const files = Array.from(store.values())
      .filter(
        (f) =>
          f.parents &&
          q.includes("'" + f.parents[0] + "' in parents") &&
          matches.every(([k, v]) =>
            k === "uid"
              ? users.includes(f.appProperties.uid)
              : f.appProperties[k] === v,
          ),
      )
      .reverse();
    const start = Number(u.searchParams.get("pageToken")) || 0;
    const end = start + Number(u.searchParams.get("pageSize"));
    return json({
      files: files.slice(start, end).map(meta),
      nextPageToken: end < files.length ? String(end) : undefined,
    });
  }
  const f = store.get(id);
  if (!f) return json({}, 404);
  return u.searchParams.has("alt") ? new Response(f.bin) : json(meta(f));
};
assert.equal((await request("", { op: "status" })).status, 401);
assert.equal(
  (
    await request("alice", { op: "status" }, null, {
      origin: "https://other.example",
    })
  ).status,
  403,
);
for (const name of identities) {
  const info = await api(name, { op: "status" });
  assert.equal(info.demo, true);
  assert.equal(info.admin, name === "alice");
  ids[name] = info.me;
}
assert.equal((await request("alice", { op: "rooms" })).status, 503);
const setup = {
  op: "connect",
  client_id: "12345678.apps.googleusercontent.com",
  client_secret: "pretend-example",
};
assert.equal((await request("bob", setup)).status, 403);
const setupResponse = await request("alice", setup);
const cookie = setupResponse.headers.get("set-cookie");
assert.match(cookie, /Secure; HttpOnly/);
assert.ok(!cookie.includes("pretend-example"));
const auth = new URL((await setupResponse.json()).url);
assert.equal(
  auth.searchParams.get("scope"),
  "https://www.googleapis.com/auth/drive.file",
);
const back = (state) =>
  chat(
    new Request(origin + "/drive-return?code=fake&state=" + state, {
      headers: { ...headers("alice"), cookie },
    }),
    env,
  );
assert.equal((await back("invalid")).headers.get("location"), "/rubaru/owner?result=failed");
assert.equal(
  (await back(auth.searchParams.get("state"))).headers.get("location"),
  "/rubaru/owner?result=connected",
);
assert.ok(!env.GRANTS.value.includes("fake-refresh"));
assert.equal((await api("alice", { op: "status" })).demo, false);
assert.equal((await request('bob',{op:'verifyDrive'})).status,403)
assert.equal((await request('bob',{op:'reconnect'})).status,403)
const verified=await api('alice',{op:'verifyDrive'})
assert.equal(verified.verified,true)
const folder=store.get(verified.folder)
assert.equal(folder.name,'Rubaru · private chats')
folder.shared=true
assert.equal((await request('alice',{op:'verifyDrive'})).status,409)
folder.shared=false
const relink=await request('alice',{op:'reconnect'})
const relinkURL=new URL((await relink.json()).url)
const callback=await chat(new Request(origin+'/drive-return?code=test&state='+relinkURL.searchParams.get('state'),{headers:{...headers('alice'),cookie:relink.headers.get('set-cookie')}}),env)
assert.equal(callback.headers.get('location'),'/rubaru/owner?result=connected')
assert.equal((await api('alice',{op:'verifyDrive'})).folder,verified.folder)
assert.equal(store.size,1)
console.log("Owner-only health check, folder permissions and no-file reconnect passed.")
console.log(
  "Session, origin, owner authorization, OAuth state and sealed grant passed.",
);
const secret = {};
for (const name of identities) {
  const key = await generate(ids[name]);
  secret[name] = key;
  await api(name, { op: "profile", name, pub: key.pub, photo: "" });
}
assert.equal(
  (
    await request("bob", {
      op: "profile",
      name: "changed",
      photo: "",
      pub: secret.alice.pub,
    })
  ).status,
  409,
);
const { room, users } = await api("alice", {
  op: "new",
  name: "Team",
  ids: [ids.bob, ids.carol],
});
const pair = await api("bob", { op: "new", ids: [ids.alice] });
assert.equal(
  pair.room.id,
  (await api("alice", { op: "new", ids: [ids.bob] })).room.id,
);
assert.equal((await api("dani", { op: "rooms" })).rooms.length, 0);
const keys = await keysFor(users);
const send = async (message, attachment) => {
  const nonce = crypto.randomUUID();
  const { box, file } = await seal(
    room,
    ids.alice,
    nonce,
    false,
    message,
    secret.alice,
    keys,
    attachment,
  );
  const form = { op: "send", room: room.id, nonce, box };
  const { post } = await api("alice", form, file);
  assert.equal((await api("alice", form, file)).post.id, post.id);
  return post;
};
const post = await send("private नमस्ते");
assert.ok(!JSON.stringify([...store.values()]).includes("private नमस्ते"));
assert.ok(!JSON.stringify([...store.values()]).includes("PRIVATE KEY"));
for (const name of ["alice", "bob", "carol"]) {
  const page = await api(name, { op: "history", room: room.id });
  assert.equal(
    (await openPost(room, page.posts[0], secret[name], keys)).text,
    "private नमस्ते",
  );
}
await assert.rejects(openPost(room, post, secret.dani, keys));
await assert.rejects(
  openPost(room, { ...post, author: ids.bob }, secret.bob, keys),
);
const edit = await seal(
  room,
  ids.alice,
  post.nonce,
  true,
  "edited",
  secret.alice,
  keys,
);
const changed = await api("alice", {
  op: "edit",
  id: post.id,
  room: room.id,
  box: edit.box,
});
assert.equal(
  (await openPost(room, changed.post, secret.bob, keys)).text,
  "edited",
);
for (const op of [
  "history",
  "preview",
  "read",
  "media",
  "send",
  "edit",
  "remove",
]) {
  assert.equal(
    (await request("dani", { op, room: room.id, id: post.id, box: edit.box }))
      .status,
    403,
  );
}
for (const op of ["edit", "remove"])
  assert.equal(
    (await request("bob", { op, room: room.id, id: post.id, box: edit.box }))
      .status,
    403,
  );
await api("bob", { op: "ping", typing: room.id });
await api("bob", { op: "read", room: room.id, at: post.at });
const page = await api("alice", { op: "history", room: room.id });
assert.equal(page.room.read[ids.bob], post.at);
assert.equal(page.users.find((p) => p.name === "bob").typing, room.id);
console.log(
  "Group and direct chats, non-member isolation, recipient decryption, sender edits, typing and read markers passed.",
);
for (const type of ["image/jpeg", "video/mp4", "audio/webm"]) {
  const original = new Blob([randomBytes(36000)], { type });
  const m = await send("media", original);
  const view = await openPost(room, m, secret.bob, keys);
  const file = await api("bob", { op: "media", room: room.id, id: m.id });
  assert.notDeepEqual(await file.arrayBuffer(), await original.arrayBuffer());
  assert.deepEqual(
    await (await openMedia(view, file, secret.bob, keys)).arrayBuffer(),
    await original.arrayBuffer(),
  );
  assert.equal(
    (await request("bob", { op: "media", room: pair.room.id, id: m.id }))
      .status,
    404,
  );
  await api("alice", { op: "remove", room: room.id, id: m.id });
  assert.equal(
    (await request("bob", { op: "media", room: room.id, id: m.id })).status,
    404,
  );
  const history = await api("bob", { op: "history", room: room.id });
  assert.ok(history.posts.find((v) => v.id === m.id).gone);
}
const passphrase = randomBytes(18).toString("hex");
const saved = await backup(secret.bob, passphrase);
const restored = await restore(saved, passphrase);
assert.equal(
  (await openPost(room, changed.post, restored, keys)).text,
  "edited",
);
console.log(
  "Encrypted photo, video and voice byte roundtrips, cross-room protection, delete and key recovery passed.",
);
for (let i = 0; i < 32; i++) await send("line " + i);
let cursor,
  items = new Set();
do {
  const result = await api("bob", {
    op: "history",
    room: room.id,
    page: cursor,
  });
  for (const item of result.posts) items.add(item.id);
  cursor = result.next;
} while (cursor);
assert.equal(items.size, 36);
console.log("History pagination passed.");
