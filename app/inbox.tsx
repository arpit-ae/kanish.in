"use client";
import {putPacket,pendingFor,forget,once,retryOnline,type Packet} from "../lib/rubaru/outbox"
import {Exit} from "./login";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Ellipsis,
  Info as Details,
  LockKeyhole,
  MessageCircle,
  Search,
  Settings2,
  SquarePen,
  Trash2,
  X,
  Image as Photo,
  Video,
  Mic,
  Pencil,
  Cloud,
  ChevronsUpDown,
  Check,

} from "lucide-react";
import { rpc, boot, panel, type Panel, type Session } from "../lib/rubaru/client";
import { openPost, seal } from "../lib/rubaru/secure";
import {
  type View,
  type Thread,
  type Profile,
  Problem,
} from "../lib/rubaru/model";
import { people, demoIds } from "../lib/rubaru/local";
import {
  Avatar,
  Create,

  Gate,
  Info,
  Modal,
  Settings,
  Ticks,
  active,
  clock,
  dateLabel,
  failure,
  title,
} from "./pieces";
import { Composer, Media } from "./composer";

type Dialog =
  | "profile"
  | "new"
  | "info"
  | "remove"
  | "demo"

  | "image"
  | null;
const titles = {
  profile: "Your profile",
  new: "New conversation",
  info: "Chat details",
  remove: "Delete message?",
  demo: "Demo profiles",

  image: "Photo",
};
const statusMsg: Record<string, string> = {
  failed:
    "Drive could not connect. Check the API, consent and original private folder.",
  cancelled: "Drive setup cancelled or expired.",
  connected: "Drive connected. A new encrypted inbox is ready.",
  original: "Reconnect using the original Google client.",
};
function screen(s: Session, p?: Panel) {
  return p?.users.find((u) => u.id !== s.me);
}
function typing(s: Session, p: Panel) {
  const someone = p.users.find(
    (u) => u.id !== s.me && u.typing === p.room.id && u.until > Date.now(),
  );
  return someone
    ? p.room.name
      ? someone.name + " is typing…"
      : "Typing…"
    : "";
}
function preview(s: Session, p: Panel) {
  const txt = typing(s, p);
  if (txt) return <em>{txt}</em>;
  const last = p.posts.at(-1);
  if (!last) return "Start a conversation";
  const prefix =
    last.author === s.me
      ? "You: "
      : p.room.name
        ? (p.users.find((u) => u.id === last.author)?.name || "").split(
            " ",
          )[0] + ": "
        : "";
  return (
    <>
      {prefix}
      {last.kind === "photo" ? (
        <>
          <Photo /> Photo
        </>
      ) : last.kind === "voice" ? (
        <>
          <Mic /> Voice message
        </>
      ) : last.kind === "video" ? (
        <>
          <Video /> Video
        </>
      ) : (
        last.text
      )}
    </>
  );
}
export default function Inbox({ sandbox = false }: { sandbox?: boolean }) {
  const [session,S]=useState<Session>(),[err,E]=useState("")
  useEffect(()=>{let alive=true;boot(sandbox).then(v=>{if(alive)S(v)}).catch(e=>{if(alive)E(failure(e))});return()=>{alive=false}},[])
  if (!session)
    return (
      <main className="launch">
        <img src="/rubaru/favicon.svg" width="52" alt="Rubaru" />
        {err ? (
          <>
            <p role="alert">{err}</p>
            <a href="/rubaru/google">Reconnect Google</a><Exit/>
            <button className="primary" onClick={() => location.reload()}>
              Retry
            </button>
            <a href="/rubaru/" target="_top">
              Sign in
            </a>
          </>
        ) : (
          <p>Opening Rubaru…</p>
        )}
      </main>
    );
  if (session.status.demo && !sandbox) return <main className="launch"><div className="gate">
    <img src="/rubaru/favicon.svg" width="48" alt="Rubaru"/><h1>Rubaru</h1>
    <p>You’re signed in. Chat is not available yet. Please check back soon.</p>
    {session.status.admin && <a className="primary" href="/rubaru/owner">Owner dashboard</a>}
    <Exit/>
  </div></main>
  if (!session.key || !session.user)
    return (
      <main className="launch">
        <Gate s={session} done={S} />
      </main>
    );
  return <Messenger s={session} update={S} />;
}
function Messenger({
  s,
  update,
}: {
  s: Session;
  update: (s: Session) => void;
}) {
  const { api, me, status } = s;
  const [rooms, Rooms] = useState<Thread[]>([]),
    [cache, Cache] = useState<Record<string, Panel>>({}),
    [selected, Pick] = useState(""),
    [ready, Ready] = useState(false);
  const [filter, Filter] = useState("All"),
    [query, Q] = useState(""),
    [find, Find] = useState(false),
    [within, Within] = useState(""),
    [dialog, Show] = useState<Dialog>(null);
  const [err, E] = useState(""),
    [busy, B] = useState(false),
    [menu, Menu] = useState(""),
    [edit, Edit] = useState<View>(),
    [remove, Remove] = useState<View>(),
    [photo, PhotoURL] = useState(""),
    [away, Away] = useState(false);
  const scroll = useRef<HTMLDivElement>(null),
    entry = useRef(true),
    state = useRef<Record<string, Panel>>({}),
    tokens = useRef<Record<string, number>>({}),
    pending = useRef<Record<string, boolean>>({}),
    choice = useRef(""),
    lastTyping = useRef(0),
    read = useRef<Record<string, number>>({}),
    opened = useRef(false),
    atBottom = useRef(true);
  type Outgoing = {id:string;room:string;text:string;at:number;waiting?:boolean;storage?:boolean;retry?:()=>void}
  const [sending,setSending]=useState<Outgoing[]>([])
  const uploads=useRef(new Map<string,Promise<void>>())
  useEffect(()=>{
    if(!sending.length)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener("beforeunload",warn)
    return ()=>window.removeEventListener("beforeunload",warn)
  },[sending.length])
  const current = cache[selected];
  const showError = (x: unknown) => {
    E(
      x instanceof Problem && x.code === 401
        ? "Your session changed. Reload to sign in again."
        : failure(x),
    );
  };
  function choose(id: string) {
    if (busy) return;
    if (choice.current !== id) {

      lastTyping.current = 0;
      Edit(undefined);
    }
    entry.current = true;
    atBottom.current = true;
    choice.current = id;
    Pick(id);
    Find(false);
    Within("");
    Menu("");
    Show(null);
    E("");
    Away(false);
  }
  function save(p: Panel) {
    const id = p.room.id;
    state.current = { ...state.current, [id]: p };
    Cache(state.current);
    Rooms((list) =>
      [p.room, ...list.filter((t) => t.id !== id)].sort(
        (a, b) => b.latest - a.latest,
      ),
    );
  }
  async function refresh(
    id: string,
    previewOnly = false,
    page?: string,
    forced = false,
  ) {
    if (!id || (!forced && pending.current[id])) return;
    const token = (tokens.current[id] || 0) + 1;
    tokens.current[id] = token;
    pending.current[id] = true;
    const top = scroll.current?.scrollHeight || 0;
    try {
      const p = await panel(s, id, state.current[id], page, previewOnly);
      if (tokens.current[id] !== token) return;
      save(p);
      setSending(list=>list.length?list.filter(m=>m.room!==id||!p.posts.some(post=>post.author===me&&post.nonce===m.id)):list)
      if (page && choice.current === id)
        requestAnimationFrame(() => {
          if (scroll.current)
            scroll.current.scrollTop += scroll.current.scrollHeight - top;
        });
    } catch (x) {
      showError(x);
    } finally {
      if (tokens.current[id] === token) pending.current[id] = false;
    }
  }
  async function list(first = false) {
    try {
      const data: { rooms: Thread[]; more: boolean } = await api({
        op: "rooms",
      });
      if (data.more) E("Showing the 500 most recently created chats.");
      Rooms(data.rooms);
      if (
        first &&
        data.rooms.length &&
        matchMedia("(min-width:761px)").matches &&
        !opened.current
      ) {
        opened.current = true;
        choose(data.rooms[0].id);
      }
      const need = data.rooms.filter(
        (t) =>
          t.id !== choice.current &&
          (!state.current[t.id] ||
            state.current[t.id].room.revision !== t.revision ||
            state.current[t.id].room.latest !== t.latest ||
            state.current[t.id].room.read[me] !== t.read[me]),
      );
      for (let i = 0; i < need.length; i += 4)
        await Promise.all(need.slice(i, i + 4).map((t) => refresh(t.id, true)));
    } catch (x) {
      showError(x);
    } finally {
      Ready(true);
    }
  }
  async function ping(id = "", away = false) {
    try {
      await api({ op: "ping", typing: id, away });
    } catch (x) {
      if (!away) showError(x);
    }
  }
  function onType() {

    if (Date.now() - lastTyping.current > 3000) {
      lastTyping.current = Date.now();
      ping(selected);
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const flag = params.get("drive");
    if (flag) history.replaceState(null, "", location.pathname);
    list(true).then(() => {
      if (flag && Object.hasOwn(statusMsg, flag)) E(statusMsg[flag]);
    });
    ping();
    const visible = () => {
      if (!document.hidden) {
        list();
        ping();
        refresh(choice.current);
      } else ping("", true);
    };
    const leave = () => ping("", true);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", leave);
    const timer = setInterval(
      () => {
        if (!document.hidden) list();
      },
      status.demo ? 3600 : 5000,
    );
    const presence = setInterval(() => {
      if (!document.hidden && Date.now() - lastTyping.current > 7000) ping();
    }, 30000);
    return () => {
      clearInterval(timer);
      clearInterval(presence);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  const socket=useRef<WebSocket|null>(null)
  const [online,Online]=useState(false)
  const [incoming,Incoming]=useState<View[]>([])
  function emit(room:string,op:string,nonce:string,box?:string){
    if(choice.current!==room)return
    const ws=socket.current
    if(ws?.readyState===1)try{ws.send(JSON.stringify({op,nonce,box}))}catch{}
  }
  useEffect(()=>{
    Incoming([]);Online(false)
    if(!selected)return
    let closed=false, failures=0,timer=0,renew=0,last=0
    const cancelled=new Set<string>()
    refresh(selected,false,undefined,true)
    const retry=()=>{if(!closed)timer=window.setTimeout(connect,Math.min(60000,2000*2**Math.min(failures++,5)))}
    async function connect(){
      if(closed||status.demo)return
      if(document.hidden){retry();return}
      try{
        const {protocols}=await api({op:"live",room:selected})
        if(closed)return
        const ws=new WebSocket("wss://kanish.in/rubaru/live",protocols)
        socket.current=ws
        ws.onopen=()=>{if(closed)return;failures=0;Online(true);renew=window.setTimeout(()=>ws.close(),840000)}
        ws.onclose=()=>{if(closed)return;clearTimeout(renew);Online(false);socket.current=null;retry()}
        ws.onmessage=async e=>{
          if(closed)return
          try{
            const {op,nonce,author,box}=JSON.parse(e.data)
            const p=state.current[selected]
            if(!p||!p.room.people.includes(author)||author===me)return
            const id=author+nonce
            if(op==="cancel"){cancelled.add(id);Incoming(v=>v.filter(m=>m.id!==id));return}
            if(op==="sync"){void refresh(selected,false,undefined,true);return}
            cancelled.delete(id)
            const msg=await openPost(p.room,{thread:selected,at:Date.now(),nonce,author,box,edited:false,gone:false,id},s.key!,p.keys)
            if(closed||cancelled.has(id)||msg.kind!=="text")return
            Incoming(v=>[...v.filter(m=>m.id!==id).slice(-49),msg])
          }catch{}
        }
      }catch{retry()}
    }
    void connect()
    const id=setInterval(()=>{
      Incoming(v=>v.length?v.filter(m=>Date.now()-m.at<120000):v)
      if(document.hidden)return
      if(socket.current?.readyState===1&&Date.now()-last<5000)return
      last=Date.now();void refresh(selected)
    },1300)
    return()=>{closed=true;clearInterval(id);clearTimeout(renew);clearTimeout(timer);socket.current?.close();socket.current=null}
  },[selected])
  function mark() {
    if (
      !current ||
      current.partial ||
      document.hidden ||
      !document.hasFocus() ||
      find ||
      dialog ||
      !atBottom.current ||
      choice.current !== selected
    )
      return;
    const t = current.room,
      at = current.posts.at(-1)?.at || 0;
    if (!at || Math.max(t.read[me], read.current[selected] || 0) >= at) return;
    read.current[selected] = at;
    api({ op: "read", room: selected, at })
      .then(() => {
        const latest = state.current[selected];
        if (latest)
          save({
            ...latest,
            room: { ...latest.room, read: { ...latest.room.read, [me]: at } },
          });
      })
      .catch(() => {
        read.current[selected] = 0;
      });
  }
  useEffect(() => {
    if (!scroll.current || !current || find) return;
    if (entry.current || atBottom.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight;
      if (!pending.current[selected] || current.posts.length > 1)
        entry.current = false;
    }
    mark();
    window.addEventListener("focus", mark);
    return () => window.removeEventListener("focus", mark);
  }, [current, dialog, find, sending,incoming]);
  useEffect(()=>{
    if(status.demo)return
    let closed=false
    async function inspect(){
     try{
      const {rules,percent}=await rpc({op:'myDrive'})
      if(closed||percent==null||percent<rules[0])return
      const label=percent>=rules[6]?'All messages queued':percent>=rules[5]?'Text only':percent>=rules[4]?'Media paused':percent>=rules[3]?'Video paused':percent>=rules[2]?'Critical storage alert':percent>=rules[1]?'Storage warning':'Storage notice'
      E(label+' · '+percent.toFixed(1)+'% of your Google storage used. Check Profile.')
     }catch{}
    }
    void inspect()
    const timer=setInterval(inspect,6*3600000)
    return ()=>{closed=true;clearInterval(timer)}
  },[me])
  const lifetime=useRef(new AbortController())
  useEffect(()=>{
    const controller=lifetime.current=new AbortController()
    pendingFor(me).then(rows=>{
      if(controller.signal.aborted)return
      for(const packet of rows){
        const {room,id,at}=packet
        const item={room,id,at,text:packet.file?"Queued attachment":"Queued message"}
        setSending(list=>[item,...list].sort((a,b)=>a.at-b.at))
        schedule(item,async()=>packet,true)
      }
    }).catch(()=>E("Device storage unavailable. Keep this tab open until messages are saved."))
    return ()=>controller.abort()
  },[me])
  function schedule(item:Outgoing,prepare:()=>Promise<Packet>,restored=false){
    const {id,room}=item
    const signal=lifetime.current.signal
    let running=false
    let cached:Packet|undefined
    function start(){
      if(running||signal.aborted)return
      running=true
      setSending(list=>list.map(m=>m.id===id?item:m))
      let persisted=restored
      const ready=(async()=>{
        const packet=cached??=await prepare()
        if(!restored){
          try{await putPacket(me,packet);persisted=true}
          catch{E("Could not save on this device. Keep Rubaru open until sent.")}
        }
        return {packet}
      })().catch((error:unknown)=>({error}))
      const previous=uploads.current.get(room)??Promise.resolve()
      const task=previous.then(async()=>{
        const result=await ready
        if("error" in result)throw result.error
        const {box,file,kind}=result.packet
        let confirmed:View|undefined
        const upload=async()=>{
          signal.throwIfAborted()
          const {post}=await api({op:"send",room,nonce:id,box,kind},file)
          if(post?.nonce!==id||post.author!==me||post.thread!==room)throw Error("Save could not be confirmed")
          confirmed=post
        }
        await retryOnline(()=>persisted?once(me,id,upload):upload(),signal,waiting=>{
          setSending(list=>list.map(m=>m.id===id?{...m,waiting}:m))
        })
        const p=state.current[room]
        if(p&&confirmed){
          try{
            const view=await openPost(p.room,confirmed,s.key!,p.keys)
            const latest=state.current[room]||p
            save({...latest,room:{...latest.room,latest:Math.max(view.at,latest.room.latest)},
              posts:[...latest.posts.filter(m=>m.id!==view.id),view].sort((a,b)=>a.at-b.at)})
          }catch{void refresh(room,false,undefined,true)}
        }
        setSending(list=>list.filter(m=>m.id!==id))
        emit(room,"sync",id)
        if(uploads.current.get(room)===task)void refresh(room,false,undefined,true)
      }).catch((error:unknown)=>{
        if(signal.aborted)return
        emit(room,"cancel",id)
        if(error instanceof Problem&&error.code===507){
          setSending(list=>list.map(m=>m.id===id?{...item,storage:true}:m))
          E(error.message)
          const resume=()=>{
            clearTimeout(timer)
            window.removeEventListener("rubaru-space",resume)
            window.removeEventListener("online",resume)
            signal.removeEventListener("abort",resume)
            if(!signal.aborted)start()
          }
          const timer=setTimeout(resume,120000)
          window.addEventListener("rubaru-space",resume)
          window.addEventListener("online",resume)
          signal.addEventListener("abort",resume)
          return
        }
        setSending(list=>list.map(m=>m.id===id?{...item,retry:start}:m))
      }).finally(()=>{
        running=false
        if(uploads.current.get(room)===task)uploads.current.delete(room)
      })
      uploads.current.set(room,task)
    }
    start()
  }
  async function send(text:string,attachment?:Blob){
    const room=selected, t=current.room
    if(edit){
      const {box}=await seal(t,me,edit.nonce,true,text,s.key!,current.keys,attachment)
      const {post}=await api({op:"edit",room,nonce:edit.nonce,id:edit.id,box})
      const p=state.current[room]
      if(p)save({...p,posts:p.posts.map(m=>m.id===post.id?{...post,kind:"text",text:text.trim()}:m)})
      emit(room,"sync",edit.nonce)
      void refresh(room,false,undefined,true)
      return
    }
    if(sending.length>=40)throw Error("Wait for pending messages to finish or retry failed uploads.")
    const id=crypto.randomUUID()
    const item:Outgoing={room,id,text:text.trim()||"Attachment",at:Date.now()}
    atBottom.current=true
    setSending(list=>[...list,item])
    lastTyping.current=0
    schedule(item,async()=>{
      const {box,file,content}=await seal(t,me,id,false,text,s.key!,current.keys,attachment)
      if(!attachment)emit(room,"draft",id,box)
      return {room,id,at:item.at,box,file,kind:content.kind}
    })
  }
  async function erase() {
    if (!remove) return;
    B(true);
    try {
      await api({ op: "remove", room: selected, id: remove.id });
      const p = state.current[selected];
      save({
        ...p,
        posts: p.posts.map((m) =>
          m.id === remove.id
            ? {
                ...m,
                gone: true,
                kind: "text",
                text: "Message deleted",
                box: "",
              }
            : m,
        ),
      });
      Edit(undefined);
      Remove(undefined);
      await refresh(selected, false, undefined, true);
    } catch (x) {
      showError(x);
    } finally {
      B(false);
      Show(null);
    }
  }
  const group = !!current?.room.name,
    contact = screen(s, current);
  const sub =
    current &&
    (typing(s, current) ||
      (group
        ? current.users
            .map((u) => (u.id === me ? "You" : u.name.split(" ")[0]))
            .join(", ")
        : contact && active(contact)
          ? "Online"
          : "Offline"));
  const matches = rooms.filter((t) => {
    const p = cache[t.id],
      q = query.trim().toLowerCase();
    return (
      (filter === "All" ||
        (filter === "Groups" ? t.people.length > 2 : t.latest > t.read[me])) &&
      (!q ||
        [
          t.name,
          ...(p?.users || []).map((u) => u.name),
          ...(p?.posts || []).map((m) => m.text),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q))
    );
  });
  const messages = (current?.posts || []).filter(
    (m) => !find || m.text.toLowerCase().includes(within.toLowerCase()),
  );
  const close = () => Show(null);
  const showPreview = () => Show("demo");
  return (
    <main
      className={"shell" + (selected ? " selected" : "")}
      onClick={() => {
        if (menu) Menu("");
      }}
    >
      <aside>
        <header className="brand">
          <strong>
            <img width="38" height="38" src="/rubaru/favicon.svg" alt="" />
            Rubaru
          </strong>
          <button
            className="primary round"
            title="New chat or group"
            aria-label="New chat or group"
            onClick={() => Show("new")}
          >
            <SquarePen size={20} />
          </button>
        </header>
        <label className="search">
          <Search size={19} />
          <input
            placeholder="Search chats"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
          {query && (
            <button onClick={() => Q("")} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </label>
        <nav>
          {["All", "Unread", "Groups"].map((f) => (
            <button
              key={f}
              className={f === filter ? "selectedTab" : ""}
              onClick={() => Filter(f)}
            >
              {f}
            </button>
          ))}
        </nav>
        <div className="list">
          {matches.map((t) => {
            const p = cache[t.id],
              other = screen(s, p),
              unread = t.latest > t.read[me] && !!p?.posts.length;
            return (
              <button
                className={"chatRow" + (t.id === selected ? " focus" : "")}
                key={t.id}
                disabled={busy}
                onClick={() => choose(t.id)}
              >
                <Avatar
                  user={other}
                  group={!!t.name}
                  size={48}
                  online={!t.name && !!other && active(other)}
                />
                <div className="summary">
                  <div>
                    <b>{p ? title(p, me) : t.name || "Opening…"}</b>
                    <time>
                      {dateLabel(t.latest) === "Today"
                        ? clock(t.latest)
                        : dateLabel(t.latest)}
                    </time>
                  </div>
                  <div>
                    <span className={unread ? "unread" : ""}>
                      {p ? preview(s, p) : "Checking messages…"}
                    </span>
                    {unread && <i aria-label="Unread" />}
                  </div>
                </div>
              </button>
            );
          })}
          {!matches.length && (
            <div className="empty">
              {ready
                ? rooms.length
                  ? "No matching chats"
                  : "Start your first chat"
                : "Opening chats…"}
              {!rooms.length && ready && (
                <button className="pale" onClick={() => Show("new")}>
                  New chat
                </button>
              )}
            </div>
          )}
        </div>
        {status.admin && <a className="pale" href="/rubaru/owner">Owner dashboard</a>}
        {status.demo && (
          <div className="demo">
            <button onClick={() => Show("demo")}>
              <span className="dot" />
              Local demo <ChevronsUpDown size={15} />
            </button>
            {status.admin ? (
              <button className="link" onClick={showPreview}>
                Connect Drive
              </button>
            ) : (
              <span>On this browser</span>
            )}
          </div>
        )}
        <button className="profile" onClick={() => Show("profile")}>
          <Avatar user={s.user!} size={40} />
          <div>
            <b>{s.user!.name}</b>
            <span>Profile &amp; Chat ID</span>
          </div>
          <Settings2 size={20} />
        </button>
      </aside>
      <section>
        {current ? (
          <>
            <header className="chatHeader">
              <button
                className="back"
                disabled={busy}
                aria-label="Back to chats"
                onClick={() => choose("")}
              >
                <ChevronLeft />
              </button>
              <button className="who" onClick={() => Show("info")}>
                <Avatar
                  size={44}
                  user={contact}
                  group={group}
                  online={!group && !!contact && active(contact)}
                />
                <div>
                  <b>{title(current, me)}</b>
                  <span
                    className={
                      typing(s, current) || sub === "Online" ? "live" : ""
                    }
                  >
                    {sub}
                  </span>
                </div>
              </button>
              {status.demo && (
                <button className="demotag" onClick={() => Show("demo")}>
                  Demo
                </button>
              )}
              <button
                aria-label="Search this chat"
                onClick={() => {
                  Find(!find);
                  Within("");
                }}
              >
                <Search size={21} />
              </button>
              <button aria-label="Chat details" onClick={() => Show("info")}>
                <Details size={21} />
              </button>
            </header>
            {find && (
              <label className="search inline">
                <Search size={17} />
                <input
                  placeholder="Search loaded messages"
                  autoFocus
                  value={within}
                  onChange={(e) => Within(e.target.value)}
                />
                <button aria-label="Close search" onClick={() => Find(false)}>
                  <X size={18} />
                </button>
              </label>
            )}
            <div
              className="history"
              ref={scroll}
              onScroll={(e) => {
                const node = e.currentTarget;
                const near =
                  node.scrollHeight - node.clientHeight - node.scrollTop < 54;
                atBottom.current = near;
                Away(!near);
                if (near) mark();
              }}
            >
              <div className="conversation">
                {current.next ? (
                  <button
                    className="older"
                    onClick={() => refresh(selected, false, current.next, true)}
                  >
                    Load earlier messages
                  </button>
                ) : (
                  <div className="secure">
                    <LockKeyhole size={13} />
                    {status.demo
                      ? "Demo · saved in this browser"
                      : online?"Live · Encrypted":"Encrypted"}
                  </div>
                )}
                {!messages.length && (
                  <span className="empty">
                    {find ? "No matching messages" : "Say hello 👋"}
                  </span>
                )}
                {messages.map((m, i) => {
                  const own = m.author === me,
                    name = current.users.find((u) => u.id === m.author)?.name;
                  return (
                    <div className="line" key={m.id}>
                      {(i === 0 ||
                        dateLabel(m.at) !== dateLabel(messages[i - 1].at)) && (
                        <div className="day">{dateLabel(m.at)}</div>
                      )}
                      <div className={"message" + (own ? " mine" : "")}>
                        {own && !m.gone && !m.invalid && (
                          <div className="options">
                            <button
                              aria-label="Message options"
                              onClick={(e) => {
                                e.stopPropagation();
                                Menu(menu === m.id ? "" : m.id);
                              }}
                            >
                              <Ellipsis size={18} />
                            </button>
                            {menu === m.id && (
                              <div className="menu">
                                {m.kind === "text" && (
                                  <button
                                    disabled={busy}
                                    onClick={() => {
                                      Edit(m);

                                    }}
                                  >
                                    <Pencil size={15} /> Edit
                                  </button>
                                )}
                                <button
                                  className="danger"
                                  disabled={busy}
                                  onClick={() => {
                                    Remove(m);
                                    Show("remove");
                                  }}
                                >
                                  <Trash2 size={15} /> Delete
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        <div
                          className={
                            "bubble" +
                            (m.kind !== "text" ? " rich" : "") +
                            (m.gone || m.invalid ? " muted" : "")
                          }
                        >
                          {!own && group && <strong>{name}</strong>}
                          {m.kind !== "text" && (
                            <Media
                              p={current}
                              post={m}
                              s={s}
                              show={(url) => {
                                PhotoURL(url);
                                Show("image");
                              }}
                            />
                          )}
                          {m.text && <span>{m.text}</span>}
                          <time>
                            {m.edited && !m.gone ? "edited · " : ""}
                            {clock(m.at)}{" "}
                            {own && !m.gone && <Ticks p={m} t={current.room} />}
                          </time>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {!find&&incoming.filter(m=>m.thread===selected&&!current.posts.some(p=>p.nonce===m.nonce&&p.author===m.author)).map(m=><div key={m.id} className="message"><div className="bubble">{group&&<strong>{current.users.find(u=>u.id===m.author)?.name}</strong>}<span>{m.text}</span><time>Syncing…</time></div></div>)}
                {!find&&sending.filter(m=>m.room===selected&&!current.posts.some(p=>p.author===me&&p.nonce===m.id)).map(m=>(
                  <div className="message mine" key={m.id} role="status">
                    <div className="bubble"><span>{m.text}</span><time>{clock(m.at)}{" "}
                      {m.retry?<><button className="link" onClick={m.retry}>Not saved · Retry</button>
                      <button aria-label="Dismiss failed message" onClick={async()=>{await forget(me,m.id);setSending(list=>list.filter(x=>x.id!==m.id))}}>×</button></>
                      :<>{m.storage?"Waiting for Drive space · ":m.waiting?"Waiting to retry · ":""}<Check aria-label="Sending" size={16}/></>}
                    </time></div>
                  </div>
                ))}
              </div>
            </div>
            {away && !find && (
              <button
                className="jump"
                onClick={() => {
                  if (scroll.current)
                    scroll.current.scrollTop = scroll.current.scrollHeight;
                }}
              >
                Latest messages
              </button>
            )}
            <Composer
              key={selected + (edit?.id || "")}
              send={send}
              typing={onType}
              edit={edit}
              cancel={() => Edit(undefined)}
              fail={E}
              stopBusy={B}
            />
          </>
        ) : (
          <div className="welcome">
            <MessageCircle size={52} />
            <h2>{selected ? "Opening chat…" : "Your conversations"}</h2>
            {selected ? (
              <button onClick={() => choose("")}>Back to chats</button>
            ) : (
              <button className="primary" onClick={() => Show("new")}>
                New chat
              </button>
            )}
          </div>
        )}
      </section>
      {err && (
        <div className="toast" role="alert">
          {err}
          <button onClick={() => E("")} aria-label="Dismiss">
            <X size={18} />
          </button>
        </div>
      )}
      {dialog && (
        <Modal title={titles[dialog]} close={close}>
          {dialog === "profile" && (
            <Settings
              s={s}

              done={(u) => {
                update(u);
                close();
                list();
                refresh(selected);
              }}
              drive={() => location.assign("/rubaru/owner")}
            />
          )}
          {dialog === "new" && (
            <Create
              s={s}
              open={(t) => {
                Filter("All");
                Q("");
                choose(t.id);
                list();
              }}
            />
          )}
          {dialog === "info" && current && <Info s={s} p={current} />}
          {dialog === "image" && (
            <img className="full" alt="Full chat photo" src={photo} />
          )}
          {dialog === "remove" && (
            <div className="stack">
              <p>
                This removes the message from the chat for everyone. Copies and
                earlier Drive versions may remain.
              </p>
              <button
                className="primary destructive"
                disabled={busy}
                onClick={erase}
              >
                Delete for everyone
              </button>
              <button onClick={close}>Cancel</button>
            </div>
          )}
          {dialog === "demo" && (
            <div className="stack">
              <div className="notice">
                This is a local demo, saved only in this browser. Use a
                different profile in a second tab to try typing, replies and
                read receipts. All demo keys are available here. Don’t enter
                private information.
              </div>
              {demoIds.map((id, i) => (
                <button
                  key={id}
                  className="contact"
                  onClick={() => {
                    if (id === me) {
                      close();
                      return;
                    }
                    sessionStorage.setItem(s.space, id);
                    location.reload();
                  }}
                >
                  <Avatar size={35} user={{ id }} />
                  {id === me ? s.user?.name : people[i]}
                  {id === me && <Check />}
                </button>
              ))}
              {status.sandbox && <a href="/rubaru/">Return to Rubaru</a>}
              {status.admin && (
                <button className="primary" onClick={showPreview}>
                  <Cloud size={17} /> Connect Google Drive
                </button>
              )}
            </div>
          )}
        </Modal>
      )}
    </main>
  );
}
