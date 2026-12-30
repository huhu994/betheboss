use std::path::Path;

/// Map raw model IDs across Antigravity, Codex, and Claude Code into crisp labels.
pub fn display_model(raw: &str) -> String {
    match raw {
        "gemini-4-neon-xhigh" => "Gemini 4 Neon (XHigh)".to_string(),
        "gemini-4-neon-high" => "Gemini 4 Neon (High)".to_string(),
        "gemini-4-neon-medium" => "Gemini 4 Neon (Medium)".to_string(),
        "gemini-4-neon-low" => "Gemini 4 Neon (Low)".to_string(),
        "gemini-4-carbon-xhigh" => "Gemini 4 Carbon (XHigh)".to_string(),
        "gemini-4-carbon-high" => "Gemini 4 Carbon (High)".to_string(),
        "gemini-4-carbon-medium" => "Gemini 4 Carbon (Medium)".to_string(),
        "gemini-4-carbon-low" => "Gemini 4 Carbon (Low)".to_string(),
        "gemini-4-hydrogen-tiered-xhigh" => "Gemini 4 Hydrogen (XHigh)".to_string(),
        "gemini-4-hydrogen-tiered-high" => "Gemini 4 Hydrogen (High)".to_string(),
        "gemini-4-hydrogen-tiered-medium" => "Gemini 4 Hydrogen (Medium)".to_string(),
        "gemini-4-hydrogen-tiered-low" => "Gemini 4 Hydrogen (Low)".to_string(),
        "__CHECKPOINT__" => "对话自动压缩 (CHECKPOINT)".to_string(),
        "__UNKNOWN__" => "未标模型名".to_string(),
        other => other.to_string(),
    }
}

pub fn model_family(raw: &str) -> &'static str {
    let low = raw.to_lowercase();
    if raw == "__CHECKPOINT__" {
        return "system";
    }
    if raw == "__UNKNOWN__" {
        return "unknown";
    }
    if low.contains("gemini")
        || low.contains("neon")
        || low.contains("carbon")
        || low.contains("hydrogen")
    {
        "gemini"
    } else if low.contains("claude") {
        "claude"
    } else if low.contains("gpt") || low.starts_with("o1") || low.starts_with("o3") || low.starts_with("o4") {
        "openai"
    } else {
        "other"
    }
}

pub fn is_asking_tool(tool_name: &str) -> bool {
    matches!(
        tool_name,
        "ask_question" | "ask_permission" | "AskUserQuestion" | "request_user_input"
    )
}

pub fn is_edit_tool(tool_name: &str) -> bool {
    matches!(
        tool_name,
        "edit_file"
            | "write_file"
            | "Edit"
            | "MultiEdit"
            | "Write"
            | "write_to_file"
            | "replace_file_content"
            | "multi_replace_file_content"
            | "apply_patch"
    )
}

pub fn short_basename(path: &str) -> String {
    let trimmed = path.trim().trim_matches('"').trim_matches('\'');
    if trimmed.is_empty() {
        return String::new();
    }
    Path::new(trimmed)
        .file_name()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| truncate_chars(trimmed, 24))
}

pub fn truncate_chars(s: &str, max_chars: usize) -> String {
    let mut out = String::new();
    for (i, ch) in s.chars().enumerate() {
        if i >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

/// UTF-8 safe short prefix of an ID (up to 8 Unicode scalar values).
pub fn short_id(s: &str) -> String {
    s.chars().take(8).collect()
}

/// Normalize noisy conversation titles (e.g. Codex attachment wrappers) into clean one-line labels.
pub fn clean_title(raw: &str, fallback: &str) -> String {
    let mut s = raw.trim();
    if let Some(idx) = s.find("## My request:") {
        s = s[idx + "## My request:".len()..].trim();
    }
    let first_line = s
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && !line.starts_with("```"))
        .unwrap_or("");
    let cleaned = first_line
        .trim_start_matches('#')
        .trim_start_matches('*')
        .trim_start_matches('-')
        .trim();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        truncate_chars(cleaned, 44)
    }
}

/// Zero-cost local rule translator turning raw tool names + targets into crisp Chinese live actions.
pub fn translate_tool_action(tool_name: &str, target: Option<&str>, in_progress: bool) -> String {
    let prefix = if in_progress { "正在" } else { "刚" };
    let short_target = target.map(short_basename).filter(|s| !s.is_empty());

    if is_asking_tool(tool_name) {
        return if in_progress {
            "✋ 等老板确认".to_string()
        } else {
            "已收到老板确认".to_string()
        };
    }

    match tool_name {
        "read_file" | "Read" | "view_file" | "view_file_outline" | "view_code_item" => {
            match short_target {
                Some(f) => format!("{prefix}读 {f}"),
                None => format!("{prefix}读文件"),
            }
        }
        "edit_file"
        | "Edit"
        | "MultiEdit"
        | "replace_file_content"
        | "multi_replace_file_content"
        | "apply_patch" => match short_target {
            Some(f) => format!("{prefix}改 {f}"),
            None => format!("{prefix}改代码"),
        },
        "write_file" | "Write" | "write_to_file" => match short_target {
            Some(f) => format!("{prefix}写 {f}"),
            None => format!("{prefix}写文件"),
        },
        "run_command" | "Bash" | "exec" | "exec_command" | "shell" | "shell_command" => {
            translate_shell_command(target, prefix)
        }
        "grep_search" | "Grep" | "find_by_name" | "Glob" | "list_dir" => match target {
            Some(t) if !t.trim().is_empty() => {
                format!("{prefix}搜 {}", truncate_chars(t.trim(), 18))
            }
            _ => format!("{prefix}查代码"),
        },
        "search_web" | "WebSearch" | "WebFetch" | "read_url_content" | "defuddle" => {
            format!("{prefix}上网查资料")
        }
        "invoke_subagent" | "Agent" | "Task" | "spawn_agent" => {
            format!("{prefix}派助手帮忙")
        }
        "send_message" | "manage_subagents" => format!("{prefix}协调子代理"),
        "manage_task" => format!("{prefix}检查后台任务"),
        "update_steps" | "update_focus" | "TodoWrite" => format!("{prefix}更新任务进度"),
        name if name.starts_with("browser_")
            || matches!(
                name,
                "navigate_page" | "take_screenshot" | "take_snapshot" | "click" | "fill"
            ) =>
        {
            format!("{prefix}操作浏览器")
        }
        name => match short_target {
            Some(t) => format!("{prefix}调用 {name} ({t})"),
            None => format!("{prefix}调用 {name}"),
        },
    }
}

fn translate_shell_command(cmd: Option<&str>, prefix: &str) -> String {
    let Some(raw) = cmd.map(str::trim).filter(|s| !s.is_empty()) else {
        return format!("{prefix}跑终端命令");
    };
    let low = raw.to_lowercase();
    if low.contains("cargo test")
        || low.contains("pytest")
        || low.contains("vitest")
        || low.contains("jest")
        || low.contains("pnpm test")
        || low.contains("npm test")
    {
        format!("{prefix}跑测试")
    } else if low.contains("cargo build")
        || low.contains("tauri build")
        || low.contains("pnpm build")
        || low.contains("npm run build")
        || low.contains("tsc")
    {
        format!("{prefix}编译构建")
    } else if low.contains("cargo fmt") || low.contains("clippy") || low.contains("eslint") {
        format!("{prefix}检查代码规范")
    } else if low.contains("git ") {
        format!("{prefix}操作 Git")
    } else if low.contains("pnpm install")
        || low.contains("npm install")
        || low.contains("brew install")
        || low.contains("pip install")
    {
        format!("{prefix}安装依赖")
    } else if low.starts_with("rg ")
        || low.contains(" rg ")
        || low.starts_with("grep ")
        || low.starts_with("ls ")
        || low.starts_with("find ")
    {
        format!("{prefix}检索本地文件")
    } else {
        let first_word = raw.split_whitespace().next().unwrap_or("命令");
        format!("{prefix}运行 {}", truncate_chars(first_word, 16))
    }
}

pub fn project_from_workspace(ws: Option<&str>) -> String {
    let Some(w) = ws.map(str::trim).filter(|s| !s.is_empty()) else {
        return "未关联项目".to_string();
    };
    Path::new(w)
        .file_name()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| truncate_chars(w, 20))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn translates_common_tools_to_chinese() {
        assert_eq!(
            translate_tool_action("read_file", Some("/repo/src/driver.rs"), true),
            "正在读 driver.rs"
        );
        assert_eq!(
            translate_tool_action("edit_file", Some("/repo/src/app.tsx"), false),
            "刚改 app.tsx"
        );
        assert_eq!(
            translate_tool_action("run_command", Some("cargo test -p core"), true),
            "正在跑测试"
        );
        assert_eq!(
            translate_tool_action("ask_question", None, true),
            "✋ 等老板确认"
        );
    }

    #[test]
    fn cleans_codex_attachment_prefix_from_title() {
        let raw = "# Files mentioned by the user:\n\n## My request:\n你能理解这个需求吗\n第二行";
        assert_eq!(clean_title(raw, "fallback"), "你能理解这个需求吗");
    }

    #[test]
    fn truncates_utf8_safely() {
        let s = "这是一个非常长的中文对话标题用来测试截断不会切坏字节边界";
        let out = truncate_chars(s, 10);
        assert_eq!(out.chars().count(), 11);
        assert!(out.ends_with('…'));
    }
}
