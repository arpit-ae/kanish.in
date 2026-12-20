import {
  act,
  check,
  Problem,
  type Profile,
  type Post,
  type Thread,
  type View,
} from "./model.ts";
import {
  generate,
  keysFor,
  openPost,
  restore,
  type Keys,
  type Identity,
} from "./secure.ts";
import { demoIds, loadKey, localStore, saveKey, seed, trust } from "./local.ts";

export type Status = {
  me: string;
  admin: boolean;
  canSetup: boolean;
  demo: boolean;
  sandbox?: boolean;
};
export type Panel = {
  room: Thread;
  users: Profile[];
  keys: Keys;
  posts: View[];
  next?: string;
  partial?: boolean;
};
export interface Session {
  status: Status;
  me: string;
  space: string;
  api: (p: any, file?: Blob) => Promise<any>;
  user: Profile | null;
  key: Identity | null;
}
export async function rpc(p: any, file?: Blob, leave = false) {
  let body: BodyInit = JSON.stringify(p);
  if (file) {
    const fd = new FormData();
    fd.set("file", file);
    fd.set("json", body);
    body = fd;
  }
  const res = await fetch("/rubaru/rubaru-api", {
    method: "POST",
    body,
    headers: file ? {} : { "Content-Type": "application/json" },
    cache: "no-store",
    keepalive: leave,
  });
  if (!res.ok) {
    let message = "Service unavailable. Please retry.";
    try {
      message = ((await res.json()) as any).error || message;
    } catch {}
    throw new Problem(message, res.status);
  }
  if (p.op === "media") return res.blob();
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw new Problem("Sign in again", 401);
  return res.json() as Promise<any>;
}
export async function boot(sandbox = false): Promise<Session> {
  const status: Status = sandbox
    ? { demo: true, admin: false, me: "examples", canSetup: false, sandbox }
    : await rpc({ op: "status" });
  const space = (status.demo ? "preview4." : "drive.") + status.me;
  let me = status.me;
  if(status.demo&&!sandbox){
    return {status,space,me,api:async()=>{throw new Error("Chat is not ready")},user:null,key:null}
  }
  if (status.demo) {
    const chosen = sessionStorage.getItem(space) || "";
    me = demoIds.includes(chosen) ? chosen : demoIds[0];
    await seed(space);
  }
  const store = localStore(space);
  const api = status.demo
    ? (p: any, file?: Blob) => act(store, me, p, file)
    : (p: any, file?: Blob) => rpc({ ...p, account: me }, file, !!p.away);
  const user: Profile | null = (await api({ op: "me" })).user;
  let key = await loadKey(space, me);
  if (user && key?.pub !== user.pub) key = null;
  if(!status.demo && user)key=await syncedIdentity(space,me,user,key)
  return { status, space, me, api, user, key };
}
async function syncedIdentity(space:string,me:string,user:Profile|null,local:Identity|null){
  const sync=(identity?:string)=>rpc({op:"deviceSync",account:me,identity})
  let {identity}=await sync()
  if(!identity){
    if(user&&!local)return null
    const candidate=local||await generate(me)
    ;({identity}=await sync(candidate.privateKey.armor()))
  }
  check(identity,"Could not sync this device. Please retry.")
  const key=await restore(identity)
  check(!user||key.pub===user.pub,"Could not verify your chat history. Open Rubaru on the original device.")
  if(!local||local.pub!==key.pub)await saveKey(space,me,key,true)
  return key
}
export async function profile(s:Session,name:string,photo:string){
  const local=s.key||await loadKey(s.space,s.me)
  const key=s.key||(s.status.demo?local||await generate(s.me):await syncedIdentity(s.space,s.me,s.user,local))
  if(!key)throw Error("Please sync from your original device.")
  if(s.status.demo&&!local)await saveKey(s.space,s.me,key)
  const {user}=await s.api({op:"profile",name,photo,pub:key.pub})
  return {...s,key,user}
}
export async function panel(
  s: Session,
  id: string,
  old?: Panel,
  page?: string,
  preview = false,
): Promise<Panel> {
  const data: { room: Thread; users: Profile[]; posts: Post[]; next?: string } =
    await s.api({ op: preview ? "preview" : "history", room: id, page });
  const { room, users } = data;
  check(
    s.key &&
      room.people.length === users.length &&
      users.find((u) => u.id === s.me)?.pub === s.key.pub,
    "A participant key is missing. Try again.",
  );
  const same =
    old &&
    old.room.id === id &&
    users.length === old.users.length &&
    users.every(
      (u, i) => old.users[i]?.id === u.id && u.pub === old.users[i]?.pub,
    );
  if (!same) await trust(s.space, s.me, users);
  const keys = same ? old.keys : await keysFor(users);
  const reset = old && old.room.revision !== room.revision && !page;
  const prior = new Map(reset ? [] : old?.posts.map((p) => [p.id, p]));
  const posts = await Promise.all(
    data.posts.map(async (p) => {
      const before = prior.get(p.id);
      if (
        same &&
        before &&
        p.box === before.box &&
        p.gone === before.gone &&
        p.edited === before.edited
      )
        return before;
      try {
        return await openPost(room, p, s.key!, keys);
      } catch {
        return {
          ...p,
          kind: "text" as const,
          invalid: true,
          text: "Message could not be verified.",
        };
      }
    }),
  );
  for (const p of posts) prior.set(p.id, p);
  return {
    room,
    keys,
    users,
    posts: Array.from(prior.values()).sort((a, b) => a.at - b.at),
    partial: preview && (!old || reset || old.partial),
    next:
      page || !old || reset || old.partial ? data.next : old.next || data.next,
  };
}
