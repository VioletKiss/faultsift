// Injected into the isolated WebView just before selecting the pattern.
function holdActivity(win, installInvoke) {
  const core = win.__TAURI__.core;
  const original = core.invoke;
  const calls = [];
  let overflow = false;
  let requested = false;
  let restored = false;
  let resume;

  const undo = installInvoke(win, (...args) => {
    const [cmd, input] = args;
    if (["pattern_activity", "source_page", "source_at_byte"].includes(cmd)) {
      if (calls.length < 5) calls.push({ cmd, ...input });
      else overflow = true;
    }
    const result = original.apply(core, args);
    if (cmd !== "pattern_activity" || requested) return result;
    requested = true;
    return result.then((value) => {
      // The driver may have already left the scenario after a failed check.
      if (restored) return value;
      return new Promise((resolve, reject) => {
        resume = (fail) => {
          if (fail) reject({ kind: "retryable", message: "测试临时读取失败" });
          else resolve(value);
        };
      });
    });
  });

  function release(fail = false) {
    if (!resume) return false;
    resume(fail);
    resume = undefined;
    return true;
  }
  return {
    calls,
    ready: () => !!resume,
    release,
    restore() {
      restored = true;
      release();
      return undo() && !overflow;
    },
  };
}

module.exports = { holdActivity };
