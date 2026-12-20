"use client";
import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Paperclip,
  SendHorizontal,
  Smile,
  Square,
  Trash2,
  X,
  Check,
} from "lucide-react";
import { openMedia } from "../lib/rubaru/secure";
import { type Panel, type Session } from "../lib/rubaru/client";
import { limit, TYPES, type View } from "../lib/rubaru/model";
import { failure } from "./pieces";

function useURL(file?: Blob) {
  const [url, U] = useState("");
  useEffect(() => {
    if (!file) {
      U("");
      return;
    }
    const next = URL.createObjectURL(file);
    U(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
export function Media({
  p,
  s,
  post,
  show,
}: {
  p: Panel;
  s: Session;
  post: View;
  show: (url: string) => void;
}) {
  const [source, S] = useState<Blob>(),
    [err, E] = useState(""),
    [version, V] = useState(0);
  const url = useURL(source),
    el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        s.api({ op: "media", room: post.thread, id: post.id })
          .then((file) => openMedia(post, file, s.key!, p.keys))
          .then((blob) => {
            if (!stopped) S(blob);
          })
          .catch(() => {
            if (!stopped) E("Retry attachment");
          });
      },
      { rootMargin: "140px" },
    );
    observer.observe(el.current!);
    return () => {
      stopped = true;
      observer.disconnect();
    };
  }, [post.id, post.hash, version, s.me]);
  return (
    <div ref={el} className={"media " + post.kind}>
      {err ? (
        <button
          onClick={() => {
            E("");
            V(version + 1);
          }}
        >
          {err}
        </button>
      ) : !url ? (
        <span>Opening {post.kind}…</span>
      ) : post.kind === "voice" ? (
        <audio controls preload="metadata" src={url} />
      ) : post.kind === "photo" ? (
        <button className="picture" onClick={() => show(url)}>
          <img src={url} alt="Chat photo" />
        </button>
      ) : (
        <video controls playsInline preload="metadata" src={url} />
      )}
    </div>
  );
}
export function Composer({
  send,
  typing,
  edit,
  cancel,
  fail,
  stopBusy,
}: {
  send: (text: string, blob?: Blob) => Promise<void>;
  typing: () => void;
  edit?: View;
  cancel: () => void;
  fail: (msg: string) => void;
  stopBusy: (v: boolean) => void;
}) {
  const [text, T] = useState(edit?.text || ""),
    [file, F] = useState<Blob>(),
    [busy, B] = useState(false),
    [emoji, J] = useState(false),
    [rec, R] = useState(false),
    [seconds, D] = useState(0);
  const picker = useRef<HTMLInputElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    alive = useRef(true);
  const url = useURL(file);
  useEffect(() => {
    alive.current = true;
    if (edit) input.current?.focus();
    return () => {
      alive.current = false;
      stop(true);
    };
  }, []);
  useEffect(() => {
    const field = input.current;
    if (field) {
      field.style.height = "auto";
      field.style.height = Math.min(130, field.scrollHeight) + "px";
    }
  }, [text]);
  useEffect(() => {
    if (!rec) return;
    const id = setInterval(() => D((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [rec]);
  useEffect(() => {
    if (seconds >= 120) stop(false);
  }, [seconds]);
  async function submit() {
    if (busy || rec || (!file && !text.trim())) return;
    B(true);
    stopBusy(true);
    J(false);
    T("");
    try {
      await send(text, file);
      if (alive.current) {
        T("");
        F(undefined);
        cancel();
      }
    } catch (x) {
      if (alive.current) T(text);
      fail(failure(x));
    } finally {
      if (alive.current) {
        B(false);
        setTimeout(() => input.current?.focus(), 10);
      }
      stopBusy(false);
    }
  }
  function stop(discard: boolean) {
    const r = recorder.current;
    if (!r) return;
    if (discard) r.onstop = null;
    if (r.state !== "inactive") r.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    recorder.current = null;
    if (alive.current) R(false);
  }
  function useFile(blob: Blob) {
    const mime = blob.type.split(";")[0];
    if (!Object.hasOwn(TYPES, mime) || !blob.size || blob.size > limit) {
      fail("Choose a supported file up to 4 MB.");
      return;
    }
    F(blob);
    fail("");
  }
  async function record() {
    let stream: MediaStream | undefined;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      fail("Voice recording needs microphone access in a supported browser.");
      return;
    }
    try {
      B(true);
      fail("");
      J(false);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mimeType) throw Error("Audio format unavailable");
      const r = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 64000,
      });
      const chunks: Blob[] = [];
      recorder.current = r;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        if (alive.current) {
          R(false);
          useFile(new Blob(chunks, { type: mimeType.split(";")[0] }));
        }
        r.stream.getTracks().forEach((t) => t.stop());
      };
      r.onerror = () => {
        stop(true);
        fail("Recording failed. Try again.");
      };
      r.start();
      D(0);
      R(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      fail(
        "Could not record. Allow microphone access and open the site in a browser.",
      );
    } finally {
      if (alive.current) B(false);
    }
  }
  const ready = !!(file || text.trim());
  return (
    <footer className="composeArea">
      {emoji && (
        <div className="emoji">
          {"😀 😅 😂 🥹 🥰 😍 😎 🥳 👍 🙌 🙏 👋 ❤️ 💜 🔥 ✨ ☕ 🏔️"
            .split(" ")
            .map((c) => (
              <button
                key={c}
                onClick={() => {
                  T((text + c).slice(0, 1000));
                  typing();
                  J(false);
                  input.current?.focus();
                }}
              >
                {c}
              </button>
            ))}
        </div>
      )}
      {edit && (
        <div className="editbar">
          Editing message
          <button aria-label="Cancel edit" onClick={cancel}>
            <X size={18} />
          </button>
        </div>
      )}
      {file && url && (
        <div className="attachment">
          {file.type.startsWith("audio/") ? (
            <audio controls src={url} />
          ) : file.type.startsWith("video/") ? (
            <video playsInline controls src={url} />
          ) : (
            <img src={url} alt="Photo preview" />
          )}
          <button
            aria-label="Remove attachment"
            disabled={busy}
            onClick={() => F(undefined)}
          >
            <X />
          </button>
        </div>
      )}
      <div className="composer">
        {rec ? (
          <>
            <button aria-label="Discard recording" onClick={() => stop(true)}>
              <Trash2 />
            </button>
            <strong className="record">
              ● Recording {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}
            </strong>
            <button
              className="primary round"
              aria-label="Stop recording"
              onClick={() => stop(false)}
            >
              <Square fill="white" size={16} />
            </button>
          </>
        ) : (
          <>
            {!edit && (
              <button
                className="clip"
                type="button"
                disabled={busy}
                title="Photo, video or audio · up to 4 MB"
                aria-label="Attach media"
                onClick={() => picker.current?.click()}
              >
                <Paperclip size={22} />
              </button>
            )}
            <input
              ref={picker}
              type="file"
              hidden
              accept="image/jpeg,image/webp,image/gif,image/png,video/mp4,video/webm,audio/mp4,audio/webm,audio/ogg,audio/wav"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) useFile(f);
                e.target.value = "";
              }}
            />
            <textarea
              ref={input}
              value={text}
              rows={1}
              aria-label="Message"
              placeholder={file ? "Add a caption…" : "Type a message…"}
              maxLength={1000}
              disabled={busy}
              onChange={(e) => {
                T(e.target.value);
                typing();
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  matchMedia("(pointer:fine)").matches
                ) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape") {
                  J(false);
                  if (edit) cancel();
                }
              }}
            />
            <button
              aria-label="Emoji"
              disabled={busy}
              onClick={() => J(!emoji)}
            >
              <Smile size={22} />
            </button>
            {!file && !edit && (
              <button
                disabled={busy}
                aria-label="Record voice message"
                onClick={record}
              >
                <Mic size={22} />
              </button>
            )}
            <button
              className="primary round"
              disabled={busy || !ready}
              onClick={submit}
              aria-label={edit ? "Save changes" : "Send"}
            >
              {busy ? "…" : edit ? <Check /> : <SendHorizontal size={21} />}
            </button>
          </>
        )}
      </div>
    </footer>
  );
}
