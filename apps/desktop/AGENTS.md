# Desktop Instructions

- Keep React source directly in `apps/desktop`; do not create `web/ui`.
- Keep FaultSift domain logic out of React and Tauri adapters.
- Request bounded ranges or aggregates from future backend APIs; never retain an entire log or result set in the UI.
- Add focused frontend tests for UI behavior introduced by the active task.
- Do not broaden Tauri permissions or add plugins without an approved need.
