use std::io::Write;
use std::process::{Command, Stdio};

use crate::model::{AgentSource, JumpResult};

/// Activate the originating macOS application for an agent card.
pub fn jump_to_agent(source: AgentSource, workspace: Option<&str>) -> JumpResult {
    #[cfg(target_os = "macos")]
    {
        match source {
            AgentSource::Antigravity => {
                let status = Command::new("open").args(["-a", "Antigravity"]).status();
                match status {
                    Ok(s) if s.success() => JumpResult {
                        ok: true,
                        message: "已切换到 Antigravity 窗口".to_string(),
                        app_name: Some("Antigravity".to_string()),
                    },
                    _ => JumpResult {
                        ok: false,
                        message: "未找到 Antigravity.app".to_string(),
                        app_name: None,
                    },
                }
            }
            AgentSource::Codex | AgentSource::ClaudeCode => {
                // Prefer running terminal / IDE apps in priority order.
                const CANDIDATES: &[(&str, &str)] = &[
                    ("ghostty", "Ghostty"),
                    ("iTerm2", "iTerm"),
                    ("Warp", "Warp"),
                    ("wezterm-gui", "WezTerm"),
                    ("Cursor", "Cursor"),
                    ("Terminal", "Terminal"),
                ];

                for &(proc_name, app_name) in CANDIDATES {
                    let running = Command::new("pgrep")
                        .args(["-x", proc_name])
                        .stdout(Stdio::null())
                        .stderr(Stdio::null())
                        .status()
                        .is_ok_and(|s| s.success());
                    if running {
                        if Command::new("open")
                            .args(["-a", app_name])
                            .status()
                            .is_ok_and(|s| s.success())
                        {
                            return JumpResult {
                                ok: true,
                                message: format!("已切换到 {app_name}"),
                                app_name: Some(app_name.to_string()),
                            };
                        }
                    }
                }

                // Match VS Code specifically by bundle path (never generic `Electron`).
                let vscode_running = Command::new("pgrep")
                    .args(["-f", "Visual Studio Code.app"])
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                    .is_ok_and(|s| s.success());
                if vscode_running
                    && Command::new("open")
                        .args(["-a", "Visual Studio Code"])
                        .status()
                        .is_ok_and(|s| s.success())
                {
                    return JumpResult {
                        ok: true,
                        message: "已切换到 Visual Studio Code".to_string(),
                        app_name: Some("Visual Studio Code".to_string()),
                    };
                }

                // Fallback: open workspace folder in Finder if available, otherwise Terminal.
                if let Some(ws) = workspace {
                    if Command::new("open").arg(ws).status().is_ok_and(|s| s.success()) {
                        return JumpResult {
                            ok: true,
                            message: "已在 Finder 中打开项目目录".to_string(),
                            app_name: Some("Finder".to_string()),
                        };
                    }
                }

                if Command::new("open")
                    .args(["-a", "Terminal"])
                    .status()
                    .is_ok_and(|s| s.success())
                {
                    JumpResult {
                        ok: true,
                        message: "已切换到 Terminal".to_string(),
                        app_name: Some("Terminal".to_string()),
                    }
                } else {
                    JumpResult {
                        ok: false,
                        message: "未能切换终端窗口".to_string(),
                        app_name: None,
                    }
                }
            }
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (source, workspace);
        JumpResult {
            ok: false,
            message: "当前平台暂不支持窗口跳转".to_string(),
            app_name: None,
        }
    }
}

pub fn copy_text(text: &str) -> bool {
    #[cfg(target_os = "macos")]
    {
        if let Ok(mut child) = Command::new("pbcopy")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(text.as_bytes());
            }
            return child.wait().is_ok_and(|s| s.success());
        }
        false
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = text;
        false
    }
}
