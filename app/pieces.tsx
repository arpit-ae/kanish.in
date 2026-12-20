"use client";
import {Exit} from "./login";
import { useRef, useState, useEffect, type ReactNode } from "react";
import {
  Camera,
  Check,
  Copy,
  Download,
  KeyRound,
  Users,
  LockKeyhole,
  X,
  Cloud,
  Plus,
  LogOut,
  Eye,
  EyeOff,
  CheckCheck,
} from "lucide-react";
import {
  rpc,
  profile,
  unlock,
  type Session,
  type Panel,
} from "../lib/rubaru/client";
import { people, demoIds } from "../lib/rubaru/local";
import { backup } from "../lib/rubaru/secure";
import {
  validPhoto,
  okUser,
  type Profile,
  type Thread,
  type View,
} from "../lib/rubaru/model";
export const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please retry.";
export const clock = (at: number) =>
  new Date(at)
    .toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
export function dateLabel(at: number) {
  const date = new Date(at),
    now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  now.setDate(now.getDate() - 1);
  return date.toDateString() === now.toDateString()
    ? "Yesterday"
    : date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}
export const title = (p: Panel, me: string) =>
  p.room.name || p.users.find((u) => u.id !== me)?.name || "Contact";
export function active(u: Profile) {
  return u.last > 0 && Date.now() - u.last < 55000;
}
export function Ticks({ p, t }: { p: View; t: Thread }) {
  const read = t.people
    .filter((id) => id !== p.author)
    .every((id) => t.read[id] >= p.at);
  return read ? (
    <CheckCheck aria-label="Read by everyone" className="ticks" size={17} />
  ) : (
    <Check aria-label="Sent" size={15} />
  );
}
function Portrait({ index: i }: { index: number }) {
  const colors = [
    "#cad7ff",
    "#f9c9bc",
    "#ffe4b7",
    "#c5eada",
    "#eed6fd",
    "#c9e3f5",
  ];
  const skin = [
    "#ba7552",
    "#e2956b",
    "#d18a5b",
    "#a96043",
    "#c87d59",
    "#b77354",
  ][i];
  const hair = [
    "#262032",
    "#412339",
    "#34222a",
    "#231f2c",
    "#502737",
    "#2b2431",
  ][i];
  const shirt = [
    "#475c95",
    "#a63154",
    "#24655e",
    "#e3a73e",
    "#7b479d",
    "#3c6689",
  ][i];
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill={colors[i]} />
      {i === 1 || i === 3 || i === 4 ? (
        <>
          <path d="M9 58Q11 51 12 28C13 2 51 0 52 27L57 57" fill={hair} />
          {i === 3 && <circle cx="44" cy="13" r="11" fill={hair} />}
        </>
      ) : null}
      <path d="M6 70Q9 49 32 49T58 70" fill={shirt} />
      <rect x="26" y="39" width="12" height="16" rx="5" fill={skin} />
      <ellipse cx="32" cy="31" rx="15.5" ry="18" fill={skin} />
      <circle cx="17" cy="33" r="3" fill={skin} />
      <circle cx="47" cy="33" r="3" fill={skin} />
      <path
        fill={hair}
        d={
          i === 1 || i === 4
            ? "M15 32Q9 12 30 8Q52 5 50 33Q40 27 35 16Q31 24 15 32"
            : "M15 32Q8 15 18 13Q22 3 35 9Q54 6 49 32L43 21Q28 26 21 19Z"
        }
      />
      {i === 2 && (
        <path d="M17 34Q32 54 47 34Q44 53 32 51Q19 50 17 34Z" fill={hair} />
      )}
      <g fill="#241927">
        <ellipse cx="26" cy="32" rx="1.45" ry="2" />
        <ellipse cx="38" cy="32" rx="1.45" ry="2" />
      </g>
      <path
        d="M29 39Q32 42 36 39"
        stroke={i === 2 ? "white" : "#743838"}
        strokeLinecap="round"
        strokeWidth="1.6"
        fill="none"
      />
      {(i === 0 || i === 4) && (
        <g fill="none" stroke="#211931" strokeWidth="1.4">
          <circle cx="25" cy="32" r="5" />
          <circle cx="39" cy="32" r="5" />
          <path d="M30 32h4" />
        </g>
      )}
    </svg>
  );
}
export function Avatar({
  user,
  group = false,
  size = 46,
  online = false,
}: {
  user?: Partial<Profile>;
  group?: boolean;
  size?: number;
  online?: boolean;
}) {
  const idx = demoIds.indexOf(user?.id || "");
  return (
    <span
      className={"avatar" + (group ? " group" : "")}
      style={{ width: size, height: size }}
    >
      {group ? (
        <Users size={size * 0.52} />
      ) : validPhoto(user?.photo) && user?.photo ? (
        <img src={user.photo} alt="" />
      ) : idx >= 0 ? (
        <Portrait index={idx} />
      ) : (
        <b>{(user?.name || "?").slice(0, 1).toUpperCase()}</b>
      )}
      {online && <em />}
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="inside">
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function CopyText({ text }: { text: string }) {
  const [copied, C] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          C(true);
          setTimeout(() => C(false), 2000);
        } catch {
          prompt("Copy this value", text);
        }
      }}
    >
      <code>{text}</code>
      {copied ? <Check size={17} /> : <Copy size={17} />}
    </button>
  );
}
function Password({ value, set }: { value: string; set: (s: string) => void }) {
  const [show, toggle] = useState(false);
  return (
    <div className="password">
      <input
        type={show ? "text" : "password"}
        placeholder="Key passphrase"
        autoComplete="off"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      <button
        type="button"
        aria-label="Show or hide password"
        onClick={() => toggle(!show)}
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
export function Gate({ s, done }: { s: Session; done: (s: Session) => void }) {
  const [name, N] = useState(""),
    [pwd, K] = useState(""),
    [key, F] = useState<File>(),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  return (
    <form
      className="gate"
      onSubmit={async (e) => {
        e.preventDefault();
        B(true);
        E("");
        try {
          if (s.user) {
            if (!key || key.size > 10000)
              throw Error("Select a Rubaru key file (.asc)");
            done(await unlock(s, await key.text(), pwd));
          } else done(await profile(s, name, ""));
        } catch (x) {
          E(
            s.user
              ? "Unable to restore. Check your key file, Chat ID and passphrase."
              : failure(x),
          );
        } finally {
          B(false);
        }
      }}
    >
      <img width="50" src="/rubaru/favicon.svg" alt="Rubaru" />
      <h1>{s.user ? "Unlock your chats" : "Welcome to Rubaru"}</h1>
      {s.user ? (
        <>
          <p>
            Choose your saved key and enter its passphrase on this device. Both
            stay in this browser.
          </p>
          <input
            aria-label="Key file"
            type="file"
            accept=".asc"
            onChange={(e) => F(e.target.files?.[0])}
          />
          <Password value={pwd} set={K} />
          <p>
            On your original device, open Profile → Save key. Without the key,
            we cannot recover your messages.
          </p>
        </>
      ) : (
        <>
          <p>Choose the name your contacts will see.</p>
          <input
            placeholder="Your name"
            aria-label="Display name"
            required
            maxLength={36}
            value={name}
            onChange={(e) => N(e.target.value)}
          />
          <p>
            Message content is encrypted on your device. Names, avatars, chat
            membership and activity are visible to the owner. Save your key
            before changing devices.
          </p>
        </>
      )}
      {err && <p role="alert">{err}</p>}
      <button className="primary" disabled={busy}>
        {busy ? "Working…" : s.user ? "Unlock" : "Create my profile"}
      </button>
      <Exit/>
    </form>
  );
}
async function thumbnail(f: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 10 * 1024 * 1024)
    throw Error("Choose JPEG, PNG or WebP up to 10 MB");
  const b = await createImageBitmap(f);
  const c = document.createElement("canvas");
  c.width = c.height = 100;
  const cut = Math.min(b.width, b.height);
  c.getContext("2d")!.drawImage(
    b,
    (b.width - cut) / 2,
    (b.height - cut) / 2,
    cut,
    cut,
    0,
    0,
    100,
    100,
  );
  b.close();
  for (const quality of [0.85, 0.66, 0.45, 0.28]) {
    const str = c.toDataURL("image/jpeg", quality);
    if (validPhoto(str)) return str;
  }
  throw Error("Choose a smaller image");
}
export function Settings({
  s,
  done,
  drive,
  saved,
}: {
  s: Session;
  saved: () => void;
  done: (s: Session) => void;
  drive: () => void;
}) {
  const [name, N] = useState(s.user!.name),
    [photo, F] = useState(s.user!.photo),
    [err, E] = useState(""),
    [pwd, K] = useState(""),
    [busy, B] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  async function go(task: () => Promise<void>) {
    B(true);
    E("");
    try {
      await task();
    } catch (x) {
      E(failure(x));
    } finally {
      B(false);
    }
  }
  return (
    <div className="stack">
      <div className="row">
        <Avatar user={{ id: s.me, photo, name }} size={66} />
        <button className="pale" onClick={() => file.current?.click()}>
          <Camera size={17} /> Change photo
        </button>
        {photo && <button onClick={() => F("")}>Remove</button>}
      </div>
      <input
        type="file"
        ref={file}
        hidden
        accept="image/jpeg,image/webp,image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) go(async () => F(await thumbnail(f)));
        }}
      />
      <label>
        Display name
        <input
          maxLength={36}
          value={name}
          onChange={(e) => N(e.target.value)}
        />
      </label>
      <button
        disabled={busy || !name.trim()}
        className="primary"
        onClick={() => go(async () => done(await profile(s, name, photo)))}
      >
        Save profile
      </button>
      <label>My {s.status.demo ? "demo " : ""}Chat ID</label>
      <CopyText text={s.me} />
      {s.status.demo && (
        <div className="notice">
          Local demo IDs only work in this browser. Open Rubaru in another tab and
          choose a different profile to test the chat.
        </div>
      )}
      {!s.status.demo && (
        <>
          <label>My key fingerprint</label>
          <CopyText text={s.key!.privateKey.getFingerprint().toUpperCase()} />
        </>
      )}
      <details open={!s.status.demo && !localStorage.getItem("saved." + s.me)}>
        <summary>
          <KeyRound size={18} /> Save key
        </summary>
        <p>
          Keep this encrypted file and your passphrase separately. Both are
          needed on a new device or after clearing browser storage. At least 12
          characters.
        </p>
        <Password value={pwd} set={K} />
        <button
          disabled={busy || pwd.length < 12}
          className="pale"
          onClick={() =>
            go(async () => {
              const text = await backup(s.key!, pwd);
              const a = document.createElement("a");
              a.download = "rubaru-" + s.me + ".asc";
              a.href = URL.createObjectURL(
                new Blob([text], { type: "application/pgp-keys" }),
              );
              a.click();
              localStorage.setItem("saved." + s.me, "1");
              saved();
              setTimeout(() => URL.revokeObjectURL(a.href), 15000);
              K("");
            })
          }
        >
          <Download size={17} /> Save key file
        </button>
      </details>
      {err && <p role="alert">{err}</p>}
      {s.status.admin && (
        <button onClick={drive} className="pale">
          <Cloud size={17} />
          {s.status.demo ? "Connect Google Drive" : "Reconnect Google Drive"}
        </button>
      )}
      {s.status.sandbox ? (
        <a href="/rubaru/">Return to Rubaru</a>
      ) : (
        <Exit/>
      )}
    </div>
  );
}
export function DriveSetup({ available }: { available: boolean }) {
  const [err, E] = useState(""),
    [busy, B] = useState(false);
  const redirect = location.origin + "/rubaru/drive-return";
  return (
    <div className="stack">
      <p lang="hi">यह सेटअप सिर्फ़ मालिक को करना है। बाकी लोगों की चैट भी इसी Drive में सेव होगी।</p>
      <ol className="driveSteps" lang="hi">
        <li><a target="_blank" rel="noreferrer" href="https://console.cloud.google.com/apis/library/drive.googleapis.com">Google Drive API</a> खोलें। Rubaru का प्रोजेक्ट चुनें या नया बनाएँ। <b>Enable</b> दबाएँ।</li>
        <li>उसी प्रोजेक्ट में <a target="_blank" rel="noreferrer" href="https://console.cloud.google.com/auth/branding">Google Auth Platform</a> पर ऐप का नाम Rubaru रखें और अपना ईमेल दर्ज करें। निजी Gmail के लिए <b>External</b> चुनें। Testing में <a target="_blank" rel="noreferrer" href="https://console.cloud.google.com/auth/audience">Audience → Test users</a> में अपना Google खाता जोड़ें। Testing में सात दिन बाद दोबारा अनुमति माँगी जा सकती है।</li>
        <li><a target="_blank" rel="noreferrer" href="https://console.cloud.google.com/auth/clients">Clients → Create client</a> में <b>Web application</b> चुनें। नीचे का पूरा पता <b>Authorized redirect URIs</b> में डालें।</li>
      </ol>
      <CopyText text={redirect}/>
      <p lang="hi"><b>Create → Download JSON</b> दबाएँ। फ़ाइल नीचे चुनें और Google पर अपने खाते से अनुमति दें।</p>
      <label className="primary upload">
        {busy ? "Connecting…" : "Choose OAuth client JSON"}
        <input
          hidden
          disabled={busy || !available}
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            e.target.value = "";
            B(true);
            E("");
            try {
              if (f.size > 32000) throw Error("Invalid client file");
              const client = JSON.parse(await f.text()).web;
              if (!client?.redirect_uris?.includes(redirect))
                throw Error("Use a Web client with the redirect URI above.");
              const { url } = await rpc({
                op: "connect",
                client_id: client.client_id,
                client_secret: client.client_secret,
              });
              window.location.assign(url);
            } catch (x) {
              E(failure(x));
              B(false);
            }
          }}
        />
      </label>
      {err && <p role="alert">{err}</p>}
      <p>
        Rubaru uses the drive.file scope for files it creates or that you explicitly open with it. Only encrypted connection credentials go in the R2 vault. Keep the same Google account and OAuth client when reconnecting.
      </p>
    </div>
  );
}
export function Create({ s, open }: { s: Session; open: (t: Thread) => void }) {
  const [sel, S] = useState<Profile[]>([]),
    [value, V] = useState(""),
    [err, E] = useState(""),
    [name, N] = useState(""),
    [busy, B] = useState(false);
  async function add(id: string) {
    if (id === s.me || !okUser(id) || sel.some((u) => u.id === id)) {
      E("Choose another person’s 24-character Chat ID.");
      return;
    }
    B(true);
    E("");
    try {
      S([...sel, (await s.api({ op: "lookup", id })).user]);
      V("");
    } catch (x) {
      E(failure(x));
    } finally {
      B(false);
    }
  }
  return (
    <div className="stack">
      <p>Add one contact to chat directly, or up to seven for a group.</p>
      {!s.status.demo && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            add(value);
          }}
        >
          <input
            placeholder="Paste Chat ID"
            maxLength={24}
            value={value}
            onChange={(e) => V(e.target.value.trim().toLowerCase())}
          />
          <button
            aria-label="Add contact"
            className="pale"
            disabled={busy || sel.length >= 7}
          >
            <Plus />
          </button>
        </form>
      )}
      {s.status.demo &&
        demoIds.map(
          (id, i) =>
            id !== s.me && (
              <button
                key={id}
                disabled={busy}
                className="contact"
                onClick={() =>
                  sel.some((u) => u.id === id)
                    ? S(sel.filter((u) => u.id !== id))
                    : add(id)
                }
              >
                <Avatar size={36} user={{ id }} />
                {sel.find((u) => u.id === id)?.name || people[i]}
                {sel.some((u) => u.id === id) ? <Check /> : <Plus />}
              </button>
            ),
        )}
      {!s.status.demo &&
        sel.map((u) => (
          <button
            className="contact"
            key={u.id}
            onClick={() => S(sel.filter((v) => v.id !== u.id))}
          >
            <Avatar user={u} />
            {u.name}
            <X />
          </button>
        ))}
      {sel.length > 1 && (
        <input
          placeholder="Group name"
          maxLength={48}
          value={name}
          onChange={(e) => N(e.target.value)}
        />
      )}
      {err && <p role="alert">{err}</p>}
      <button
        className="primary"
        disabled={busy || !sel.length || (sel.length > 1 && !name.trim())}
        onClick={async () => {
          B(true);
          try {
            open(
              (await s.api({ op: "new", ids: sel.map((u) => u.id), name }))
                .room,
            );
          } catch (x) {
            E(failure(x));
          } finally {
            B(false);
          }
        }}
      >
        {sel.length > 1 ? "Create group" : "Open chat"}
      </button>
    </div>
  );
}
export function Info({ p, s }: { p: Panel; s: Session }) {
  return (
    <div className="stack">
      <h3>{title(p, s.me)}</h3>
      <div className="notice">
        <LockKeyhole size={16} /> End-to-end encrypted text and media. Verify
        these key fingerprints with each other using another trusted channel.
        Rubaru remembers each first key on this browser.
      </div>
      {p.users.map((u) => (
        <div className="stack" key={u.id}>
          <div className="row">
            <Avatar user={u} size={36} />
            <strong>
              {u.name}
              {u.id === s.me ? " (you)" : ""}
            </strong>
          </div>
          <CopyText text={u.id} />
          <small className="fingerprint">
            {p.keys.lookup[u.id]
              .getFingerprint()
              .toUpperCase()
              .match(/.{1,4}/g)
              ?.join(" ")}
          </small>
        </div>
      ))}
      <p>
        Profile photos, names, group names, times, membership and activity are
        visible to the service. Keys are saved on this device. An exported key
        also opens past messages.
      </p>
      <p>
        One check means saved. Two blue checks mean everyone else opened the
        chat and reached the latest message.
      </p>
    </div>
  );
}
