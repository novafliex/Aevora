use slu_utils::windows::Com;
use windows::Win32::{
    Foundation::{VARIANT_FALSE, VARIANT_TRUE},
    System::TaskScheduler::{
        IExecAction2, ITaskFolder, ITaskService, TASK_ACTION_EXEC, TASK_CREATE_OR_UPDATE,
        TASK_LOGON_INTERACTIVE_TOKEN, TASK_RUNLEVEL_HIGHEST, TASK_TRIGGER_LOGON, TaskScheduler,
    },
};
use windows_core::{BSTR, Interface};

use crate::{error::Result, modules::startup::domain::StartupSystem};

use slu_ipc::identity::{TASK_FOLDER as GROUP_FOLDER, TASK_NAME as SERVICE_TASK_NAME};

/// Startup through a Task Scheduler task, so the service runs elevated without a UAC prompt.
pub struct WindowsStartup;

impl WindowsStartup {
    unsafe fn get_task_service() -> Result<ITaskService> {
        unsafe {
            let task_service: ITaskService = Com::create_instance(&TaskScheduler)?;
            task_service.Connect(
                &Default::default(),
                &Default::default(),
                &Default::default(),
                &Default::default(),
            )?;
            Ok(task_service)
        }
    }

    unsafe fn register_task(folder: &ITaskFolder, task_name: &str, task_xml: &BSTR) -> Result<()> {
        unsafe {
            folder.RegisterTask(
                &task_name.into(),
                task_xml,
                TASK_CREATE_OR_UPDATE.0,
                &Default::default(),
                &Default::default(),
                TASK_LOGON_INTERACTIVE_TOKEN,
                &Default::default(),
            )?;
            log::debug!("Registered task {task_name}");
            Ok(())
        }
    }
}

impl StartupSystem for WindowsStartup {
    fn create() -> Self {
        Self
    }

    fn register_service(&self) -> Result<()> {
        let service_path = std::env::current_exe()?;
        Com::run_with_context(|| unsafe {
            let task_service = Self::get_task_service()?;
            // Preserve disabled logon on repair. Never inspect or delete upstream tasks.
            let old_task = task_service
                .GetFolder(&GROUP_FOLDER.into())
                .and_then(|folder| folder.GetTask(&SERVICE_TASK_NAME.into()))
                .ok();
            let root_folder = task_service.GetFolder(&"\\".into())?;

            let task = task_service.NewTask(0)?;
            task.Principal()?.SetRunLevel(TASK_RUNLEVEL_HIGHEST)?;

            let settings = task.Settings()?;
            settings.SetPriority(2)?;
            settings.SetHidden(VARIANT_TRUE)?;
            settings.SetAllowDemandStart(VARIANT_TRUE)?;
            settings.SetDisallowStartIfOnBatteries(VARIANT_FALSE)?;
            settings.SetStopIfGoingOnBatteries(VARIANT_FALSE)?;

            let triggers = task.Triggers()?;
            if let Some(old) = old_task {
                let old_triggers = old.Definition()?.Triggers()?;
                task.SetTriggers(&old_triggers)?;
            } else {
                triggers.Create(TASK_TRIGGER_LOGON)?;
            }

            let actions = task.Actions()?;
            let exec_action: IExecAction2 = actions.Create(TASK_ACTION_EXEC)?.cast()?;
            exec_action.SetPath(&service_path.to_string_lossy().to_string().into())?;
            exec_action.SetArguments(&"--startup".into())?;

            let mut task_xml = BSTR::new();
            task.XmlText(&mut task_xml)?;
            Self::register_task(
                &root_folder,
                &format!("{GROUP_FOLDER}\\{SERVICE_TASK_NAME}"),
                &task_xml,
            )?;
            Ok(())
        })
    }

    fn set_run_on_logon(&self, enabled: bool) -> Result<()> {
        Com::run_with_context(|| unsafe {
            let task_service = Self::get_task_service()?;
            let folder = task_service.GetFolder(&GROUP_FOLDER.into())?;
            let task = folder.GetTask(&SERVICE_TASK_NAME.into())?;
            let task = task.Definition()?;
            let triggers = task.Triggers()?;
            triggers.Clear()?;
            if enabled {
                triggers.Create(TASK_TRIGGER_LOGON)?;
            }
            let mut task_xml = BSTR::new();
            task.XmlText(&mut task_xml)?;
            Self::register_task(&folder, SERVICE_TASK_NAME, &task_xml)?;
            Ok(())
        })
    }

    fn unregister_service(&self) -> Result<()> {
        Com::run_with_context(|| unsafe {
            let task_service = Self::get_task_service()?;
            if let Ok(folder) = task_service.GetFolder(&GROUP_FOLDER.into()) {
                if folder.GetTask(&SERVICE_TASK_NAME.into()).is_ok() {
                    folder.DeleteTask(&SERVICE_TASK_NAME.into(), 0)?;
                }
            }
            Ok(())
        })
    }
}
