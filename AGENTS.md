### Description

This repository contains arbitrary tools that:
- represented as single self-contained HTML file
- do not require any external resources (e.g. JS/CSS scripts)

### Common Constraints

- Tools are local-first and work without external dependencies.
- UI is a light/white theme.
- Controls use SVG icon buttons.
- Files are loaded from local disk with browser file inputs and `FileReader`.
- The repository is intentionally minimal: open the HTML files directly in a browser.

### Tools

- **Diff Viewer** (`diff_viewer.html`)
  - Compares two text inputs using multiple comparison modes.
  - Supports loading each side from local files or editing/pasting text directly in the textareas.
  - Supports drag and drop for both input files.
  - Supports `Plain text`, `Env`, `Log`, `CSV`, `JSON`, and `YAML` comparison modes.
  - `Env` mode compares `key=value` entries by key and only performs inline comparison for matching keys.
  - `CSV` mode compares selected columns and distinguishes duplicate headers and missing columns.
  - `JSON` mode parses both sides as JSON and compares structured paths while ignoring formatting differences.
  - `YAML` uses an embedded browser bundle of `yaml` 2.9.1 with its ISC notice. Preserve offline operation and the license.
  - Compares in a cancellable worker, using unique anchors and bounded Myers searches. Large unresolved blocks are flagged.
  - Renders the active view in pages. F7 and Shift+F7 navigate groups of changes. Export always includes every row.
  - Saves input pairs of up to 2,000,000 combined characters when browser storage permits.
  - Can ignore row order by sorting comparable rows before diffing.
  - Shows both `side-by-side` and `unified` diff views.
  - Highlights intraline character changes for modified lines.
  - Shows summary counters for unchanged, added, removed, and changed lines.
  - Can swap left/right inputs.
  - Can clear the current comparison.
  - Can export the unified diff as a separate self-contained HTML file.
  - For files from 8 MiB or inputs totaling at least 8,388,608 characters, keeps an index in a dedicated worker and requests 250-row pages. Large files bypass textareas and storage. F7 and Shift+F7 cross page boundaries. The rail covers one page. Long previews are clipped, the unified HTML export includes full text.
  - Large text, log and CSV comparisons use bounded alignment. Large ENV, JSON and YAML comparisons match keys or paths. Keep format limits and error messages in sync with README.md.
  - Use `node regression.cjs --benchmark` for generated 50, 100 and 150 MiB pairs in each comparison mode.

- **JSON Formatter** (`json_formatter.html`)
  - Loads JSON from a local file or accepts pasted/typed JSON.
  - Formats JSON while preserving numeric literals and key order. Duplicate keys stop formatting. A large input remains downloadable on error or cancellation.
  - Renders a structured tree view with per-node collapse/expand.
  - Supports `Expand all` and `Collapse all`.
  - Supports copying the formatted JSON to the clipboard.
  - Supports downloading formatted output as `*.formatted.json`.
  - Supports toggling line wrap in the raw JSON editor.
  - Supports hiding/showing the raw JSON panel while keeping the tree visible.
  - Persists UI settings in `localStorage`. Only editable documents up to 1,500,000 characters also save text, file metadata and collapsed nodes.
  - Restores saved state from `localStorage` on reload when possible.
  - Large editable trees start collapsed and child rendering is chunked. Files from 8 MiB and pasted inputs from 8,388,608 characters use a streaming worker and read-only pages. Display up to 200 rows per page, expand and collapse within the page, search across pages with Ctrl/Cmd+F and F3, cancel with Esc and export the complete result.
  - Run `node regression.cjs --benchmark-json` for JSON Formatter file tests at 50, 100 and 150 MiB.
  - Supports `Ctrl+Enter` / `Cmd+Enter` to trigger formatting.

- **Timestamp Converter** (`timestamp_converter.html`)
  - Uses two editable panels for small inputs. Supports file selection, file drops and pasting on either side.
  - Scans automatically while the user types or pastes input, without requiring a convert button.
  - Converts likely Unix timestamps from the left panel into backtick-wrapped ISO-8601 UTC values in the right panel.
  - Converts backtick-wrapped ISO-8601 UTC values from the right panel back into Unix timestamps in the left panel.
  - Converts timestamp value tokens in valid JSON while preserving unrelated text and number literals.
  - Falls back to plain-text scanning when the input is not valid JSON.
  - Detects likely Unix timestamps in text, JSON numbers, and numeric strings.
  - Supports both second-based and millisecond-based Unix timestamps for left-to-right conversion.
  - Includes a summary section with counts and a table of detected values, inferred units, converted values, and locations.
  - Persists small sessions in `localStorage` when the combined length is below 2,097,152 characters.
  - Files from 2 MiB and large pasted documents use a worker and read-only previews with up to 100 matches per page. Counts, Copy and Download cover the whole converted document. Esc cancels conversion. See README.md for JSON and memory limits.
  - Use `node regression.cjs --benchmark-time` for timestamp conversion and download checks on generated files of 50, 100 and 150 MiB.

- **Base64 Tool** (`base64_tool.html`)
  - Uses a two-panel layout with plain UTF-8 text on the left and encoded output on the right.
  - Both panels are editable and conversion happens automatically while the user types or pastes input.
  - Supports left-to-right encoding and right-to-left decoding.
  - Supports standard Base64 and Base64URL alphabets.
  - Supports optional padding emission for encoded output.
  - Accepts padded and unpadded Base64/Base64URL input during decoding.
  - Uses UTF-8-safe browser encoding and decoding for text workflows.
  - Reports decode errors instead of guessing when input is not valid Base64 text.
  - Persists the last edited panel and selected options for ordinary text in `localStorage`. Regenerates the other panel on load.
  - Open or drop files on the left for encoding or on the right for decoding. A worker reads the file stream in aligned blocks (6 MiB for encoding, 8 MiB for decoding). Preserve UTF-8 boundaries, whitespace handling, trailing padding validation and binary bytes.
  - Files and pastes of at least 8,388,608 UTF-16 code units use paged read-only previews with progress and cancellation. Only options persist. Pasted content uses text validation. Binary files use a hex preview.
  - Download saves the full conversion. Copy uses the full encoded side. Clear returns to editable mode.
  - Use `node regression.cjs --benchmark-base64` to measure both directions and check the downloaded bytes on generated 50, 100 and 150 MiB inputs.

- **JWT Inspector** (`jwt_inspector.html`)
  - Parses an existing JWT token into header, payload, and signature parts.
  - Decodes Base64URL header and payload and shows them in editable JSON panels.
  - Allows editing header, payload, and signature parts locally.
  - Rebuilds the JWT token automatically when editable parts change.
  - Supports signature generation modes for local workflows: keep edited signature, fake signature, or empty signature.
  - Surfaces basic diagnostics such as malformed token structure, Base64URL decode errors, JSON parse errors, and simple `exp` status checks.
  - Is intended for offline inspection and local token-shape generation, not for real cryptographic verification.
  - Persists only the selected mode. Clear and reload discard the token and its decoded fields.
  - Accepts one compact JWT by file input, drop or paste. Below 1 MiB it stays editable. At 1 MiB or above a worker reads aligned 4 MiB blocks, validates Base64URL and UTF-8 JSON objects up to 512 levels deep and extracts only top-level summary claims. Signature bytes remain unverified.
  - Large previews use independent read-only pages. Copy uses the complete token. Download saves the full token or individual part without reserializing decoded JSON. Esc cancels pending inspection. Clear restores editing.
  - Use `node regression.cjs --benchmark-jwt` for generated 50, 100 and 150 MiB long-string and array samples, including token and payload download checks.

- **Log Viewer** (`log_viewer.html`)
  - Loads a single local log file or accepts pasted log text directly.
  - Is intended for offline inspection of backend and browser logs in a browser-only workflow.
  - Parses common application log shapes such as Spring / Java logs, timestamp-prefixed generic logs, browser-console style logs, and raw lines.
  - Groups multiline stack traces and continuation lines under the originating log entry.
  - Renders parsed logs as structured rows rather than a single raw text block.
  - Uses a worker-based parser with progress updates during large file reading and preprocessing.
  - Uses virtualized rendering for the log entry list to keep scrolling responsive on large files.
  - Automatically detects the log format and ignores outdated parse results.
  - Supports filtering by `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, and `FATAL`.
  - Matches literal text and regexes against the original log entries, including continuation lines.
  - Highlights log levels with distinct colors while preserving a light theme.
  - Opens multiline details and stack traces in dialogs.
  - Supports copying or exporting the currently filtered subset of log text.
  - Persists filters and UI settings in `localStorage`. Log contents are not saved.
  - For inputs from 8 MiB, a dedicated worker keeps source text and a compact entry index. It filters, prepares visible rows, builds overview markers and exports matching entries. Virtualization remains active. Detail dialogs page through long records. Esc cancels work and Parse log rebuilds the index.
  - Use `node regression.cjs --benchmark-log` for generated 50, 100 and 150 MiB Log Viewer tests.

### Notes For Future Updates

- Keep tools as single-file HTML documents unless there is a clear reason to change the repository model.
- Update this document when a new tool is added, a tool is removed, or user-visible behavior changes.
- Do not claim persistence, export, copy, or advanced interactions unless they are present in the actual HTML implementation.

### Candidate Tools

The following tools are planned candidates and are **not implemented yet**. These descriptions are drafts and should be adjusted before development.
