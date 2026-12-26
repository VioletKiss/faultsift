mod document;
mod error;
mod session;
#[cfg(test)]
mod tests;
use document::{
    Activity, Bucket, Document, Evidence, LocatedEvidence, MinuteLocation, Neighbors, Page,
    PatternPage, Profile, Sample, Summary,
};
use error::{CommandError, Reply};
use session::{Progress, RecoverError, Sessions};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
fn begin_open(state: State<'_, Sessions>, request: String) -> Reply<()> {
    state.begin(&request)
}

#[tauri::command]
async fn open_log(
    window: WebviewWindow,
    state: State<'_, Sessions>,
    request: String,
    profile: Profile,
) -> Reply<Option<Summary>> {
    let job = state.start(&request)?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        if job.cancelled() {
            return Ok(None);
        }
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("打开本地日志")
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        if job.cancelled() {
            return Ok(None);
        }
        let path = file.into_path().map_err(|_| "请选择本地日志文件。")?;
        Document::open(&path, profile, &job).map(Some)
    })
    .await
    .map_err(|_| CommandError::Other("打开日志时发生错误，请重新选择文件。"))
    .and_then(|r| r);
    state.finish(result)
}
#[tauri::command]
async fn recover_open(
    app: AppHandle,
    request: String,
    previous_id: Option<String>,
) -> Result<Option<Summary>, RecoverError> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Sessions>()
            .recover(&request, previous_id.as_deref())
    })
    .await
    .map_err(|_| CommandError::Other("无法确认打开结果，请重新打开日志。"))?
}
#[tauri::command]
fn open_progress(
    state: State<'_, Sessions>,
    request: String,
    include_name: Option<bool>,
) -> Reply<Option<Progress>> {
    state.progress(&request, include_name.unwrap_or(false))
}
#[tauri::command]
fn cancel_open(state: State<'_, Sessions>, request: String) -> Reply<()> {
    state.cancel(&request)
}
#[tauri::command]
fn close_log(state: State<'_, Sessions>, id: String) -> Reply<()> {
    state.close(&id)
}

async fn query<T: Send + 'static>(
    app: AppHandle,
    id: String,
    read: impl FnOnce(&Document) -> Reply<T> + Send + 'static,
) -> Reply<T> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = app.state::<Sessions>();
        let doc = store.current(&id)?;
        doc.fresh()?;
        let result = read(&doc)?;
        doc.fresh()?;
        store.current(&id)?;
        Ok(result)
    })
    .await
    .map_err(|_| "读取任务意外中止，请重新打开日志。")?
}
#[tauri::command]
async fn timeline_page(app: AppHandle, id: String, page: usize) -> Reply<Page<Bucket>> {
    query(app, id, move |doc| doc.buckets(page)).await
}
#[tauri::command]
async fn locate_minute(app: AppHandle, id: String, start: i64) -> Reply<MinuteLocation> {
    query(app, id, move |doc| doc.locate_minute(start)).await
}
#[tauri::command]
async fn pattern_page(
    app: AppHandle,
    id: String,
    bucket: Option<i64>,
    page: usize,
) -> Reply<PatternPage> {
    query(app, id, move |doc| doc.groups(bucket, page)).await
}
#[tauri::command]
async fn pattern_activity(app: AppHandle, id: String, index: usize) -> Reply<Activity> {
    query(app, id, move |doc| doc.pattern_activity(index)).await
}
#[tauri::command]
async fn pattern_neighbors(
    app: AppHandle,
    id: String,
    index: usize,
    bucket: i64,
) -> Reply<Neighbors> {
    query(app, id, move |doc| doc.pattern_neighbors(index, bucket)).await
}
#[tauri::command]
async fn source_page(
    app: AppHandle,
    id: String,
    index: usize,
    sample: Sample,
    page: i64,
) -> Reply<Evidence> {
    query(app, id, move |doc| doc.evidence(index, sample, page)).await
}

#[tauri::command]
async fn source_at_byte(
    app: AppHandle,
    id: String,
    index: usize,
    sample: Sample,
    offset: String,
) -> Reply<LocatedEvidence> {
    query(app, id, move |doc| {
        doc.source_at_byte(index, sample, &offset)
    })
    .await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![
            begin_open,
            open_log,
            recover_open,
            open_progress,
            cancel_open,
            close_log,
            timeline_page,
            locate_minute,
            pattern_page,
            pattern_activity,
            pattern_neighbors,
            source_page,
            source_at_byte
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
