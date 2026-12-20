import {
  act,
  check,
  Problem,
  type Repo,
  type Row,
  type Profile,
  type Thread,
} from "./model.ts";
import { generate, keysFor, restore, seal, type Identity } from "./secure.ts";
let dbPromise: Promise<IDBDatabase> | undefined;
function db() {
  return (dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("rubaru-device-v2", 1);
    r.onupgradeneeded = () => {
      for (const key of ["keys", "rows", "files"])
        r.result.createObjectStore(key);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
async function access(
  bucket: string,
  key: string | IDBKeyRange,
  op: "get" | "put" | "list" | "add" | "merge",
  value?: any,
): Promise<any> {
  const base = await db();
  return new Promise((resolve, reject) => {
    const t = base.transaction(
      bucket,
      op === "get" || op === "list" ? "readonly" : "readwrite",
    );
    const s = t.objectStore(bucket);
    let output: any;
    const r =
      op === "get" || op === "merge"
        ? s.get(key)
        : op === "list"
          ? s.getAll(key)
          : op === "add"
            ? s.add(value, key as string)
            : s.put(value, key as string);
    r.onsuccess = () => {
      output = r.result;
      if (op === "merge") {
        if (!output) {
          t.abort();
          return;
        }
        output = {
          ...output,
          modified: Date.now(),
          tags: { ...output.tags, ...value.tags },
          data: value.data ?? output.data,
        };
        s.put(output, key as string);
      }
    };
    t.oncomplete = () => resolve(output);
    t.onabort = () => reject(t.error || new Error("Local storage unavailable"));
  });
}
export async function saveKey(
  space: string,
  id: string,
  identity: Identity,
  replace = false,
) {
  const k = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    k,
    new TextEncoder().encode(identity.privateKey.armor()),
  );
  await access("keys", space + ":identity:" + id, replace ? "put" : "add", {
    k,
    iv,
    data,
  });
}
export async function loadKey(space: string, id: string) {
  const box = await access("keys", space + ":identity:" + id, "get");
  if (!box) return null;
  return restore(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: box.iv },
        box.k,
        box.data,
      ),
    ),
  );
}
export async function trust(space: string, me: string, peers: Profile[]) {
  for (const p of peers) {
    const key = space + ":pin:" + me + ":" + p.id;
    let pin = await access("keys", key, "get");
    if (!pin) {
      try {
        await access("keys", key, "add", p.pub);
        pin = p.pub;
      } catch {
        pin = await access("keys", key, "get");
      }
    }
    check(
      pin === p.pub,
      "Security key changed for " +
        p.name +
        ". Sending is paused. Verify the Chat ID and key.",
      409,
    );
  }
}
export function localStore(space: string): Repo {
  const prefix = space + "/";
  return {
    async list(tags, limit, cursor, users) {
      const rows: Row[] = await access(
        "rows",
        IDBKeyRange.bound(prefix, prefix + "\uffff"),
        "list",
      );
      const filtered = rows
        .filter(
          (row) =>
            Object.entries(tags).every(([k, v]) => row.tags[k] === v) &&
            (!users || users.includes(row.tags.uid)),
        )
        .sort((a, b) => b.at - a.at);
      const start = Number(cursor) || 0;
      return {
        rows: filtered.slice(start, start + limit),
        next:
          start + limit < filtered.length ? String(start + limit) : undefined,
      };
    },
    async read(id) {
      const r = await access("rows", prefix + id, "get");
      if (!r) throw new Problem("Message not found", 404);
      return r;
    },
    async binary(id) {
      const r = await access("files", prefix + id, "get");
      if (!r) throw new Problem("Attachment missing", 404);
      return r;
    },
    async create(tags, data, blob) {
      const id = crypto.randomUUID(),
        now = Date.now();
      const row = { id, at: now, modified: now, tags, data };
      if (blob) await access("files", prefix + id, "put", blob);
      await access("rows", prefix + id, "add", row);
      return row;
    },
    async patch(id, tags, data, blob) {
      if (blob) await access("files", prefix + id, "put", blob);
      return access("rows", prefix + id, "merge", { tags, data });
    },
  };
}
export const people = [
  "Aarav",
  "Meera Singh",
  "Kabir Joshi",
  "Aditi Rao",
  "Zoya Khan",
  "Neel Patel",
];
export const demoIds = people.map(
  (_, i) => "de00" + String(i + 1).padStart(20, "0"),
);
export async function seed(space: string) {
  const run = async () => {
    if (await access("keys", space + ":seed", "get")) return;
    const repo = localStore(space);
    const ids = demoIds;
    const persons: Profile[] = [],
      priv: Identity[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let key = await loadKey(space, id);
      if (!key) {
        key = await generate(id);
        await saveKey(space, id, key);
      }
      priv.push(key);
      const existing = (await act(repo, id, { op: "me" })).user;
      const user =
        existing ||
        (
          await act(repo, id, {
            op: "profile",
            pub: key.pub,
            name: people[i],
            photo: "",
          })
        ).user;
      persons.push(user);
      await act(repo, id, { op: "ping", away: true });
    }
    const plans: [string, number[], [number, string][]][] = [
      [
        "",
        [5],
        [
          [5, "Are you free for a call later?"],
          [0, "Yes, after 6 works for me."],
        ],
      ],
      ["", [4], [[4, "That playlist is so good 🎧"]]],
      [
        "",
        [3],
        [
          [3, "How did the presentation go?"],
          [0, "It went really well. Thanks for asking!"],
        ],
      ],
      ["", [2], [[2, "Chai break at 4? ☕"]]],
      [
        "Weekend crew",
        [1, 2, 3],
        [
          [2, "The trail opens at sunrise."],
          [1, "I’ll bring breakfast!"],
          [3, "I’m in! 🌄"],
        ],
      ],
      [
        "",
        [1],
        [
          [1, "Pahadon mein weekend? 🏔️"],
          [0, "Bilkul! Where are we going?"],
          [1, "How about this place?"],
          [1, "@postcard"],
          [0, "This looks perfect! 😍"],
          [1, "Saturday morning chalein?"],
        ],
      ],
    ];
    for (let i = 0; i < plans.length; i++) {
      const [name, nums, items] = plans[i];
      const { room: t }: { room: Thread } = await act(repo, ids[0], {
        op: "new",
        name,
        ids: nums.map((n) => ids[n]),
      });
      const keys = await keysFor(
        t.people.map((id) => persons[ids.indexOf(id)]),
      );
      let at =
        Date.now() -
        (plans.length - i - 1) * 1000 * 60 * 21 -
        (items.length + 1) * 60000;
      for (const [n, text] of items) {
        at += 60000;
        const nonce = crypto.randomUUID();
        const card = text === "@postcard";
        const pic = card ? await postcard() : undefined;
        const { box, file } = await seal(
          t,
          ids[n],
          nonce,
          false,
          card ? "" : text,
          priv[n],
          keys,
          pic,
        );
        const row = await repo.create(
          { type: "post", author: ids[n], room: t.id, nonce },
          box,
          file,
        );
        await access("rows", space + "/" + row.id, "put", { ...row, at });
      }
      const tags: Record<string, string> = { latest: String(at) };
      for (const id of t.people)
        tags["r" + id] =
          id === ids[0] && (i === 3 || i === 4) ? "0" : String(at);
      await repo.patch(t.id, tags);
    }
    await access("keys", space + ":seed", "put", true);
  };
  if (navigator.locks) await navigator.locks.request(space, run);
  else await run();
}
async function postcard(): Promise<Blob> {
  const image = new Image();
  image.src = "/rubaru/valley.svg";
  await image.decode();
  const c = document.createElement("canvas");
  c.width = 880;
  c.height = 500;
  c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Image unavailable"))),
      "image/jpeg",
      0.91,
    ),
  );
}
