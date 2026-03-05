//! Markdown sanitization pipeline — pure string processing, no regex crate.
//! Port of src/sanitizer.js for use in the Rust clipboard hygiene thread.

fn is_artifact_char(c: char) -> bool {
    matches!(
        c,
        '\u{200B}' | '\u{200C}' | '\u{200D}' | '\u{FEFF}' | '\u{00AD}' | '\u{2060}' | '\u{180E}'
    )
}

fn is_unicode_space(c: char) -> bool {
    matches!(
        c,
        '\u{00A0}' | '\u{2000}'..='\u{200A}' | '\u{202F}' | '\u{205F}' | '\u{3000}'
    )
}

fn remove_artifacts(text: &str) -> String {
    text.chars()
        .filter_map(|c| {
            if is_artifact_char(c) {
                None
            } else if is_unicode_space(c) {
                Some(' ')
            } else {
                Some(c)
            }
        })
        .collect()
}

fn trim_trailing_whitespace(text: &str) -> String {
    text.split('\n')
        .map(|line| line.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
}

fn starts_with_code_fence(trimmed: &str) -> bool {
    let backtick_count = trimmed.chars().take_while(|&c| c == '`').count();
    if backtick_count >= 3 {
        return true;
    }
    let tilde_count = trimmed.chars().take_while(|&c| c == '~').count();
    tilde_count >= 3
}

fn is_list_line(line: &str) -> bool {
    let trimmed = line.trim_start();
    if trimmed.starts_with("- ")
        || trimmed.starts_with("* ")
        || trimmed.starts_with("+ ")
    {
        return true;
    }
    // Check for numbered list: digits followed by . or ) then space
    let mut chars = trimmed.chars();
    let first = chars.next();
    if let Some(c) = first {
        if c.is_ascii_digit() {
            // Consume remaining digits
            let rest: String = chars.collect();
            let after_digits: String = rest.chars().skip_while(|c| c.is_ascii_digit()).collect();
            if after_digits.starts_with(". ") || after_digits.starts_with(") ") {
                return true;
            }
        }
    }
    false
}

fn strip_leading_whitespace(text: &str) -> String {
    let mut in_code_fence = false;
    text.split('\n')
        .map(|line| {
            let trimmed = line.trim_start();
            if starts_with_code_fence(trimmed) {
                in_code_fence = !in_code_fence;
                return line.to_string();
            }
            if in_code_fence {
                return line.to_string();
            }
            if is_list_line(line) {
                return line.to_string();
            }
            if trimmed.starts_with('>') {
                return line.to_string();
            }
            trimmed.to_string()
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn is_heading(line: &str) -> bool {
    let hash_count = line.chars().take_while(|&c| c == '#').count();
    if hash_count == 0 || hash_count > 6 {
        return false;
    }
    line.len() > hash_count && line.as_bytes()[hash_count] == b' '
}

fn fix_heading_space(line: &str) -> String {
    let hash_count = line.chars().take_while(|&c| c == '#').count();
    if (1..=6).contains(&hash_count) && line.len() > hash_count {
        let after = line.as_bytes()[hash_count];
        if after != b' ' && after != b'#' {
            return format!("{} {}", &line[..hash_count], &line[hash_count..]);
        }
    }
    line.to_string()
}

fn normalize_headings(text: &str) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut result: Vec<String> = Vec::new();

    for i in 0..lines.len() {
        let fixed = fix_heading_space(lines[i]);
        let is_h = is_heading(&fixed);

        if is_h {
            // Ensure blank line before heading (unless at start)
            if !result.is_empty() && result.last().is_some_and(|l| !l.is_empty()) {
                result.push(String::new());
            }
            result.push(fixed);
            // Ensure blank line after heading
            if i + 1 < lines.len() && !lines[i + 1].is_empty() {
                result.push(String::new());
            }
        } else {
            result.push(fixed);
        }
    }

    result.join("\n")
}

fn parse_list_marker(line: &str) -> Option<(usize, &str)> {
    let indent_len = line.len() - line.trim_start().len();
    let trimmed = line.trim_start();
    if trimmed.starts_with("- ")
        || trimmed.starts_with("* ")
        || trimmed.starts_with("+ ")
    {
        return Some((indent_len, trimmed));
    }
    // Numbered list
    let mut chars = trimmed.chars().peekable();
    if chars.peek().is_some_and(|c| c.is_ascii_digit()) {
        let digit_count = trimmed.chars().take_while(|c| c.is_ascii_digit()).count();
        let rest = &trimmed[digit_count..];
        if rest.starts_with(". ") || rest.starts_with(") ") {
            return Some((indent_len, trimmed));
        }
    }
    None
}

fn normalize_list_indentation(text: &str) -> String {
    text.split('\n')
        .map(|line| {
            if let Some((indent_len, rest)) = parse_list_marker(line) {
                let level = indent_len.div_ceil(2);
                format!("{}{}", "  ".repeat(level), rest)
            } else {
                line.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn fix_numbered_lists(text: &str) -> String {
    let mut counters: Vec<usize> = vec![0];
    let mut last_indent: Option<usize> = None;
    let mut result: Vec<String> = Vec::new();

    for line in text.split('\n') {
        let trimmed = line.trim_start();
        let indent = line.len() - trimmed.len();

        // Check if this is a numbered list item
        let digit_count = trimmed.chars().take_while(|c| c.is_ascii_digit()).count();
        if digit_count > 0 {
            let after = &trimmed[digit_count..];
            if after.starts_with(". ") || after.starts_with(") ") {
                let sep = &after[..1]; // "." or ")"
                let content = &after[2..];
                let level = indent / 2;

                // Grow counters if needed
                while counters.len() <= level {
                    counters.push(0);
                }
                // Reset deeper counters when returning to shallower level
                if let Some(last) = last_indent {
                    if level < last {
                        for c in counters.iter_mut().skip(level + 1) {
                            *c = 0;
                        }
                    }
                }

                counters[level] += 1;
                last_indent = Some(level);

                result.push(format!(
                    "{}{}{} {}",
                    " ".repeat(indent),
                    counters[level],
                    sep,
                    content
                ));
                continue;
            }
        }

        // Reset numbering on blank lines
        if trimmed.is_empty() {
            last_indent = None;
            for c in counters.iter_mut() {
                *c = 0;
            }
        }
        result.push(line.to_string());
    }

    result.join("\n")
}

fn collapse_blank_lines(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut newline_count = 0;

    for c in text.chars() {
        if c == '\n' {
            newline_count += 1;
            if newline_count <= 2 {
                result.push(c);
            }
        } else {
            newline_count = 0;
            result.push(c);
        }
    }

    result
}

pub fn sanitize(text: &str) -> String {
    if text.trim().is_empty() {
        return String::new();
    }

    let result = remove_artifacts(text);
    let result = trim_trailing_whitespace(&result);
    let result = strip_leading_whitespace(&result);
    let result = normalize_headings(&result);
    let result = normalize_list_indentation(&result);
    let result = fix_numbered_lists(&result);
    collapse_blank_lines(&result)
    // No trailing newline for clipboard hygiene (matches JS { trailingNewline: false })
}
