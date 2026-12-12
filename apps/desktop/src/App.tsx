import { useCallback, useEffect, useRef, useState } from "react";
import { call, type Profile, type Summary } from "./api";
import { Investigation } from "./Investigation";
import "./App.css";

export default function App() {
  const [profile, setProfile] = useState<Profile>("springModern");
  const [doc, setDoc] = useState<Summary | null>(null),
    [busy, setBusy] = useState(false),
    [stopping, setStopping] = useState(false),
    [error, setError] = useState("");
  const active = useRef<string | null>(null);
  const open = useCallback(async () => {
    if (active.current) return;
    const request = crypto.randomUUID();
    active.current = request;
    setStopping(false);
    setError("");
    try {
      await call("begin_open", { request });
      setBusy(true);
      const next = await call("open_log", { request, profile });
      if (next) setDoc(next);
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = null;
      setBusy(false);
      setStopping(false);
    }
  }, [profile]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void open();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  const cancel = async () => {
    const request = active.current;
    if (!request) return;
    setStopping(true);
    try {
      await call("cancel_open", { request });
    } catch (e) {
      setError(String(e));
      setStopping(false);
    }
  };
  const close = async () => {
    if (!doc || busy) return;
    try {
      await call("close_log", { id: doc.id });
      setDoc((current) => (current?.id === doc.id ? null : current));
      setError("");
    } catch (e) {
      setError(String(e));
    }
  };
  const controls = (
    <div className="open-controls">
      <label>
        日志格式
        <select
          value={profile}
          disabled={busy}
          onChange={(e) => setProfile(e.target.value as Profile)}
        >
          <option value="springModern">Spring Boot Modern</option>
          <option value="springClassic">Spring Boot Classic</option>
          <option value="logback">Logback</option>
          <option value="log4j2">Log4j2</option>
        </select>
      </label>
      <button className="primary" onClick={open} disabled={busy}>
        打开日志<span aria-hidden="true">↗</span>
      </button>
    </div>
  );
  return (
    <div className="app">
      <header className="topbar">
        <div className="identity">
          <span className="brand-icon" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          FaultSift
        </div>
        {doc ? (
          <div className="actions">
            {controls}
            <button onClick={close} disabled={busy}>
              关闭文件
            </button>
          </div>
        ) : (
          <span className="workspace-name">本地日志工作台</span>
        )}
      </header>
      {busy && (
        <div className="banner" role="status">
          正在打开并分析日志…{" "}
          <button disabled={stopping} onClick={cancel}>
            {stopping ? "取消中…" : "取消"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="banner error">
          {error}
        </p>
      )}
      {doc ? (
        <Investigation doc={doc} key={doc.id} />
      ) : (
        <main className="landing">
          <section className="open-card">
            <div className="file-symbol" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            <h1>打开日志</h1>
            <p>选择 Java 日志格式，在本机分析时间线、故障模式与原文。</p>
            {controls}
            <div className="shortcut">
              <kbd>Ctrl</kbd> + <kbd>O</kbd>
              <span>打开本地文件</span>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
