import {
  check,
  okFile,
  Problem,
  type Repo,
  type Row,
  type Tags,
} from "../lib/rubaru/model.ts";

const base = "https://www.googleapis.com/drive/v3/";
const upload = "https://www.googleapis.com/upload/drive/v3/";
const fields =
  "id,createdTime,modifiedTime,description,appProperties,parents,trashed";
export async function google(
  token: string,
  url: string,
  init: RequestInit = {},
) {
  const h = new Headers(init.headers);
  h.set("Authorization", "Bearer " + token);
  const res = await fetch(url, { ...init, headers: h });
  if(res.status===403){
    const reason:any=await res.clone().json().catch(()=>null)
    if(reason?.error?.errors?.some((x:any)=>x.reason==="storageQuotaExceeded"))throw new Problem("Your Google Drive is full.",507)
  }
  if (res.status === 404)
    throw new Problem("That item is no longer available", 404);
  if (res.status === 429)
    throw new Problem("Storage busy. Wait a moment and try again.", 429);
  if (!res.ok)
    throw new Problem(
      "Drive request failed. Check your Google Drive connection and storage.",
      503,
    );
  return res;
}
type Target = { driveId: string; folder: string };
const folderMime = "application/vnd.google-apps.folder";
export async function checkFolder(token:string,folder:string) {
  check(okFile(folder),"Invalid folder",409)
  const meta:any=await (await google(token,base+"files/"+folder+"?fields=id,trashed,shared,mimeType,capabilities(canAddChildren),appProperties")).json()
  check(meta.id===folder&&!meta.trashed&&!meta.shared&&meta.mimeType===folderMime&&meta.capabilities?.canAddChildren===true&&meta.appProperties?.rubaru==="v2","Restore the original private Rubaru folder and its write permission.",409)
}
export async function initDrive(token:string,previous?:Target):Promise<Target>{
  const a:any=await (await google(token,base+"about?fields=user(permissionId)")).json()
  const driveId=a.user?.permissionId
  check(driveId,"Drive identity not available")
  if(previous){
   check(previous.driveId===driveId,"Please reconnect the original Drive account",409)
   await checkFolder(token,previous.folder)
   return {folder:previous.folder,driveId}
  }
  const data:any=await (await google(token,base+"files?fields=id",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({name:"Rubaru · private chats",mimeType:folderMime,appProperties:{rubaru:"v2"}})
  })).json()
  await checkFolder(token,data.id)
  return {folder:data.id,driveId}
}
export function repo(token: string, folder: string): Repo {
  check(okFile(folder));
  function row(x: any): Row {
    check(
      !x.trashed && x.parents?.includes(folder) && x.appProperties?.type,
      "Item access denied",
      403,
    );
    return {
      id: x.id,
      at: Date.parse(x.createdTime),
      modified: Date.parse(x.modifiedTime),
      data: x.description || "",
      tags: x.appProperties,
    };
  }
  async function write(id: string, tags: Tags, data?: string, blob?: Blob) {
    if (id) check(okFile(id));
    const meta = JSON.stringify({
      ...(id
        ? {}
        : {
            name: "Rubaru · " + tags.type + " · " + crypto.randomUUID(),
            parents: [folder],
            mimeType: "application/octet-stream",
          }),
      description: data,
      appProperties: tags,
    });
    let type = "application/json",
      body: BodyInit = meta;
    if (blob) {
      const br = "rubaru_" + crypto.randomUUID();
      type = "multipart/related; boundary=" + br;
      body = new Blob(
        [
          "--" +
            br +
            "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
          meta,
          "\r\n--" + br + "\r\nContent-Type: application/octet-stream\r\n\r\n",
          blob,
          "\r\n--" + br + "--\r\n",
        ],
        { type },
      );
    }
    const url =
      (blob ? upload : base) +
      "files" +
      (id ? "/" + id : "") +
      "?fields=" +
      fields +
      (blob ? "&uploadType=multipart" : "");
    return row(
      await (
        await google(token, url, {
          method: id ? "PATCH" : "POST",
          headers: { "Content-Type": type },
          body,
        })
      ).json(),
    );
  }
  function match(k: string, v: string) {
    check(/^[a-zA-Z0-9_-]+$/.test(k) && /^[a-zA-Z0-9_-]+$/.test(v));
    return "appProperties has { key='" + k + "' and value='" + v + "' }";
  }
  return {
    async list(tags, limit, cursor, users) {
      let q =
        "trashed = false and '" +
        folder +
        "' in parents and " +
        Object.entries(tags)
          .map(([k, v]) => match(k, v))
          .join(" and ");
      if (users)
        q +=
          " and (" + users.map((uid) => match("uid", uid)).join(" or ") + ")";
      const p = new URLSearchParams({
        q,
        fields: "nextPageToken,files(" + fields + ")",
        pageSize: String(limit),
        orderBy: "createdTime desc",
        spaces: "drive",
      });
      if (cursor) p.set("pageToken", cursor);
      const payload: any = await (
        await google(token, base + "files?" + p)
      ).json();
      return {
        rows: (payload.files || []).map(row),
        next: payload.nextPageToken,
      };
    },
    async read(id) {
      check(okFile(id));
      return row(
        await (
          await google(token, base + "files/" + id + "?fields=" + fields)
        ).json(),
      );
    },
    create: (tags, data, blob) => write("", tags, data, blob),
    patch: write,
    async binary(id) {
      check(okFile(id));
      return (await google(token, base + "files/" + id + "?alt=media")).blob();
    },
  };
}
