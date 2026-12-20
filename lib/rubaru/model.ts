// Shared persistence contract. The preview uses a separate, browser-local implementation.
export interface Row {
  id: string;
  at: number;
  modified: number;
  tags: Record<string, string>;
  data: string;
}
export type Tags = Row["tags"];
export interface Repo {
  list(
    tags: Tags,
    limit: number,
    cursor?: string,
    users?: string[],
  ): Promise<{ rows: Row[]; next?: string }>;
  read(id: string): Promise<Row>;
  create(tags: Tags, data: string, blob?: Blob): Promise<Row>;
  patch(id: string, tags: Tags, data?: string, blob?: Blob): Promise<Row>;
  binary(id: string): Promise<Blob>;
}
export interface Profile {
  id: string;
  name: string;
  photo: string;
  pub: string;
  last: number;
  typing: string;
  until: number;
}
export interface Thread {
  id: string;
  name: string;
  people: string[];
  latest: number;
  read: Record<string, number>;
  created: number;
  revision: string;
}
export interface Post {
  id: string;
  thread: string;
  author: string;
  at: number;
  edited: boolean;
  nonce: string;
  box: string;
  gone: boolean;
}
export type Kind = "text" | "voice" | "photo" | "video";
export type Content = {
  kind: Kind;
  text: string;
  mime?: string;
  hash?: string;
};
export type View = Post & Content & { invalid?: boolean };
export const limit = 4 * 1024 * 1024;
export const okUser = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{24}$/.test(id);
export const okFile = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{8,160}$/.test(id);
export const validPhoto = (v: unknown) =>
  typeof v === "string" &&
  (!v ||
    (/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(v) && v.length < 7400));
export const TYPES: Record<string, Kind> = {
  "image/jpeg": "photo",
  "image/png": "photo",
  "image/webp": "photo",
  "image/gif": "photo",
  "video/mp4": "video",
  "video/webm": "video",
  "audio/mp4": "voice",
  "audio/webm": "voice",
  "audio/ogg": "voice",
  "audio/wav": "voice",
};
export class Problem extends Error {
  code: number;
  constructor(message: string, code = 400) {
    super(message);
    this.code = code;
  }
}
export function check(
  ok: unknown,
  message = "Invalid request",
  code = 400,
): asserts ok {
  if (!ok) throw new Problem(message, code);
}
function person(r: Row): Profile {
  const { name, photo, pub } = JSON.parse(r.data),
    { uid, last, typing, until } = r.tags;
  return {
    id: uid,
    name,
    photo,
    pub,
    last: Number(last) || 0,
    typing,
    until: Number(until) || 0,
  };
}
function thread(r: Row): Thread {
  const { people, name } = JSON.parse(r.data);
  return {
    id: r.id,
    people,
    name,
    created: r.at,
    revision: r.tags.revision || "",
    latest: Number(r.tags.latest) || r.at,
    read: Object.fromEntries(
      people.map((id: string) => [id, Number(r.tags["r" + id]) || 0]),
    ),
  };
}
function post(r: Row): Post {
  const { room, author, nonce, edited, gone } = r.tags;
  return {
    id: r.id,
    thread: room,
    author,
    nonce,
    at: r.at,
    edited: edited === "1",
    gone: gone === "1",
    box: r.data,
  };
}
export async function act(
  store: Repo,
  me: string,
  p: any,
  blob?: Blob,
): Promise<any> {
  check(okUser(me), "Sign in required", 401);
  const now = Date.now();
  const first = async (tags: Tags) => (await store.list(tags, 1)).rows[0];
  const mine = () => first({ type: "user", uid: me });
  async function members(ids: string[]) {
    const all = (
      await store.list({ type: "user" }, 24, undefined, ids)
    ).rows.map(person);
    return ids.flatMap((id) => {
      const user = all.find((u) => u.id === id);
      return user ? [user] : [];
    });
  }
  async function room(id: string) {
    check(okFile(id));
    const r = await store.read(id);
    check(
      r.tags.type === "room" &&
        r.tags["u" + me] === "1" &&
        thread(r).people.includes(me),
      "Chat unavailable",
      403,
    );
    return r;
  }
  if (p.op === "me") {
    const u = await mine();
    return { user: u ? person(u) : null };
  }
  if (p.op === "profile") {
    const { name, photo, pub } = p;
    check(
      typeof name === "string" &&
        name.trim().length >= 1 &&
        name.length <= 36 &&
        validPhoto(photo),
      "Check your name and profile photo",
    );
    check(
      typeof pub === "string" &&
        pub.startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----") &&
        pub.length < 2000,
      "Invalid public key",
    );
    const old = await mine();
    check(
      !old || person(old).pub === pub,
      "This account already has an encryption key. Restore it first.",
      409,
    );
    const data = JSON.stringify({ name: name.trim(), photo, pub });
    const tags = { type: "user", uid: me, last: String(now) };
    return {
      user: person(
        old
          ? await store.patch(old.id, tags, data)
          : await store.create(tags, data),
      ),
    };
  }
  if (p.op === "lookup") {
    check(okUser(p.id), "Enter the 24 characters of a Chat ID");
    const user = await first({ type: "user", uid: p.id });
    check(user, "No account with this ID. Ask them to open Rubaru first.", 404);
    const { name, photo, id, pub } = person(user);
    return { user: { id, name, photo, pub } };
  }
  if (p.op === "rooms") {
    const rooms: Thread[] = [];
    let token: string | undefined;
    do {
      const result = await store.list(
        { type: "room", ["u" + me]: "1" },
        100,
        token,
      );
      for (const row of result.rows)
        if (thread(row).people.includes(me)) rooms.push(thread(row));
      token = result.next;
    } while (token && rooms.length < 500);
    return { rooms: rooms.sort((a, b) => b.latest - a.latest), more: !!token };
  }
  if (p.op === "new") {
    check(
      Array.isArray(p.ids) &&
        p.ids.length >= 1 &&
        p.ids.length <= 7 &&
        p.ids.every(okUser),
      "Choose 1 to 7 contacts",
    );
    const people = [me, ...p.ids].sort();
    check(
      new Set(people).size === people.length,
      "Each contact must be different",
    );
    const group = people.length > 2;
    check(
      !group ||
        (typeof p.name === "string" && p.name.trim() && p.name.length <= 48),
      "Enter a group name",
    );
    const users = await members(people);
    check(
      users.length === people.length,
      "A contact is missing. Check every Chat ID.",
    );
    const tags: Tags = { type: "room" };
    for (const id of people) tags["u" + id] = "1";
    if (!group) {
      tags.pair = people.join("-");
      const old = await first(tags);
      if (old) return { room: thread(old), users };
    }
    const row = await store.create(
      tags,
      JSON.stringify({ people, name: group ? p.name.trim() : "" }),
    );
    return { room: thread(row), users };
  }
  if (p.op === "ping") {
    const who = await mine();
    check(who, "Create a profile first", 409);
    if (p.typing) await room(p.typing);
    await store.patch(who.id, {
      last: p.away ? "0" : String(now),
      typing: p.typing || "-",
      until: String(p.typing ? now + 6500 : 0),
    });
    return { ok: true };
  }
  // Check for retries in parallel with membership. Writes still require membership.
  const [r, existing] = await Promise.all([
    room(p.room),
    p.op === "send" && okFile(p.room) && typeof p.nonce === "string" && /^[0-9a-f-]{36}$/.test(p.nonce)
      ? first({type:"post", room:p.room, author:me, nonce:p.nonce})
      : undefined
  ]);
  const t = thread(r);
  if (p.op === "live") return {id:t.id};
  if (p.op === "history" || p.op === "preview") {
    check(!p.page || (typeof p.page === "string" && p.page.length < 4000));
    const [msgs, users] = await Promise.all([
      store.list(
        { type: "post", room: t.id },
        p.op === "preview" ? 1 : 30,
        p.page,
      ),
      members(t.people),
    ]);
    return { room: t, users, posts: msgs.rows.map(post), next: msgs.next };
  }
  if (p.op === "read") {
    check(typeof p.at === "number" && Number.isSafeInteger(p.at) && p.at > 0);
    const at = Math.min(p.at, now);
    if (at > t.read[me]) await store.patch(t.id, { ["r" + me]: String(at) });
    return { at };
  }
  function validBox() {
    check(
      typeof p.box === "string" &&
        p.box.length > 100 &&
        p.box.length <= 16000 &&
        /^[a-zA-Z0-9+/]+=*$/.test(p.box),
      "Encrypted message is too large or invalid",
    );
  }
  if (p.op === "send") {
    validBox();
    check(typeof p.nonce === "string" && /^[0-9a-f-]{36}$/.test(p.nonce));
    check(!blob || blob.size <= limit + 16384, "Attachment is too large");
    const tags = { type: "post", room: t.id, author: me, nonce: p.nonce };
    const sent = existing || (await store.create(tags, p.box, blob));
    if (sent.at >= t.latest)
      await store.patch(t.id, {
        latest: String(sent.at),
        ["r" + me]: String(sent.at),
      });
    return { post: post(sent) };
  }
  check(okFile(p.id));
  const m = await store.read(p.id);
  check(
    m.tags.type === "post" && m.tags.room === t.id && m.tags.gone !== "1",
    "Message unavailable",
    404,
  );
  if (p.op === "media") return store.binary(m.id);
  check(m.tags.author === me, "Only the sender can change this message", 403);
  if (p.op === "edit") {
    validBox();
    const changed = await store.patch(m.id, { edited: "1" }, p.box);
    await store.patch(t.id, { revision: crypto.randomUUID() });
    return { post: post(changed) };
  }
  if (p.op === "remove") {
    const removed = await store.patch(
      m.id,
      { gone: "1" },
      "",
      new Blob([new Uint8Array([0])]),
    );
    await store.patch(t.id, { revision: crypto.randomUUID() });
    return { post: post(removed) };
  }
  throw new Problem("Unknown request");
}
