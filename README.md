# HTML Tools

Single-file HTML tools for offline work in environments where you cannot install any external applications

## Repository Model

Each tool is a self-contained page:

- no build step
- no package installation
- no external JS or CSS dependencies
- open the `*.html` file directly in a browser

The tools are designed for offline and local workflows

## Included Tools

### `diff_viewer.html`

Compares two text inputs or files and renders the result in browser.
Rich UI with support of different file formats:
![Diff Viewer screenshot 1](screenshots/diff_viewer/1.png)

Allows to define patterns that should be ignored when comparing files,
i.e. timestamps in log files:
![Diff Viewer screenshot 3](screenshots/diff_viewer/3.png)

Features:

- plain-text diff
- `Env` mode for `key=value` comparison by key
- `Log` mode for log-oriented comparison
- `CSV` mode with duplicate-aware column selection and header comparison
- `JSON` mode with distinct paths for nested objects and literal keys, including large numeric values
- YAML 1.2 with flow syntax, quoted and block scalars, aliases, merges and multiple documents
- side-by-side and unified views
- intraline change highlighting
- whitespace-ignore mode
- row-order-ignore mode
- invisible-character visualization
- ignore patterns and skip-line patterns
- drag-and-drop file loading
- paired file opening from the UI
- refresh from disk for files opened through the File System Access picker
- unified diff export as standalone HTML
- toggle to show or hide unchanged lines

Use **F7** or **Shift+F7** to jump to the next or previous group of changes. Click a colored mark on the right to go to a group, or drag the rail to scroll. Switching views or hiding unchanged lines keeps the current group selected. Press **Esc** or **Cancel** to stop a comparison.

The viewer compares in a background worker. It strips matching edges, uses unique lines as anchors in large regions, then applies a bounded Myers search between anchors. A notice identifies simplified results when a block exceeds the search budget. Alignment may differ for repeated lines. The viewer renders only nearby pages, so use the standalone export to search the entire comparison with the browser's Find command. It includes unchanged and offscreen rows. Pairs larger than 2,000,000 characters combined are not saved on reload.

#### Comparing large files

Opening a file of at least 8 MiB keeps its contents out of the textareas and browser storage. Combined inputs of at least 8,388,608 characters also use the large comparison engine. The worker reads both inputs into memory, indexes records and builds HTML for 250 result rows at a time. Memory use depends on the number of records, character set, path lengths and sorting options. Close the comparison with **Clear** to release the index.

Enter a page number or use the arrow buttons to browse. The rail covers the current page. **F7** and **Shift+F7** work across the full comparison. Hide unchanged rows to page through changes only. Long rows show up to 4,096 characters around the first difference. The standalone HTML report includes the full unified text with line prefixes, including unchanged rows. Large exports can use substantial extra memory. Cancelling an export releases the index. Use **Generate diff** to compare the loaded files again.

- Text, log and CSV matching preserves common edges and looks ahead up to 128 records for a match. Long or repeated insertions may appear as larger replacements. The viewer reports when it gives up searching a block.
- ENV, JSON and YAML match keys or paths. The large JSON parser preserves number spelling, checks duplicate keys and supports up to 512 nesting levels. Ignoring array order requires extra memory for sorting.
- Large YAML supports simple mappings and lists, independent block records and document streams. Complex records use the embedded YAML parser. Individual chunks are limited to 2,097,152 characters. Oversized indivisible records and constructs such as aliases spanning chunks can require explicit line comparison in **Plain text**. A parser error never switches modes automatically.

Run `node regression.cjs --benchmark` with Playwright Core and Edge to time all six modes on generated pairs of approximately 50, 100 and 150 MiB per file. It checks the edit counts and jumps to a change. The files contain short ASCII records with two edits per pair. Timings include file input, comparison and the first result page. The benchmark uses up to 300 MiB of temporary file space and removes its fixtures after the run.

The offline HTML includes the browser parser from [yaml 2.9.1](https://www.npmjs.com/package/yaml/v/2.9.1) and its ISC license. The inline bundle exports `parseAllDocuments` from `yaml/browser/dist/index.js` as `YAML`. Cyclic aliases, excessive alias expansion, duplicate keys and unsupported tags produce a comparison error.

### `json_formatter.html`

Formats JSON and renders a structured tree view.

Features:

- load JSON from file or paste text
- formatting that preserves numeric literals and key order, with a warning for duplicate keys
- collapsible tree rendering
- expand all / collapse all
- copy formatted JSON
- download formatted output
- wrap toggle for raw editor
- raw panel hide/show
- persisted UI settings and editor state for editable documents up to 1,500,000 characters
- large editable trees start collapsed and long lists show 100 items per page

#### Large JSON files

Opening a file of at least 8 MiB starts formatting immediately. Pasting at least 8,388,608 characters also uses this mode. A worker reads 2 MiB chunks and builds an indexed output file. The editor and tree show a read-only page of up to 200 rows. Very long lines continue on subsequent pages. Tree controls affect the visible page. Enter a page number to jump directly to it.

Use **Ctrl+F** or **Cmd+F** to search the entire formatted file. Search matches literal text with the same case. Press **F3** to find the next match or **Esc** to stop searching or formatting. Download and copy use the full output. Clipboard size limits depend on the browser and OS. After a formatting error or cancellation, the original input remains available for download until you clear it or open another document.

The worker accepts UTF-8 and BOM-marked UTF-16. It checks duplicate keys and limits nesting to 512 containers. Memory use depends on output size and the keys in open objects. Large documents are omitted from browser storage. Download the result before closing the page.

Run `node regression.cjs --benchmark-json` with Playwright Core and Edge to generate and test files of approximately 50, 100 and 150 MiB. The benchmark measures opening through first display, jumping to the last page and finding a marker at the end of the document. It removes its temporary files after the run.

### `timestamp_converter.html`

Converts likely Unix timestamps and ISO-8601 UTC values in both directions.

Features:

- two editable panels
- automatic conversion while typing or pasting
- targeted conversion of values in JSON while preserving unrelated text, keys and numeric literals
- fallback text scanning when input is not JSON
- seconds, fractional seconds through millisecond precision, and milliseconds from 2000 to 2100 UTC
- summary table of detected conversions
- restored small editor sessions and units, including numeric strings

#### Converting timestamp files

Open or drop a file on the **left** to convert Unix seconds and milliseconds to UTC. Use the **right** panel for the reverse direction. ISO dates must be enclosed in backticks. A newly opened ISO file has no history of the original units. Whole seconds become Unix seconds. Dates with nonzero fractional seconds become Unix milliseconds.

Files of at least 2 MiB and pastes of at least 2,097,152 characters are processed in a worker. It holds the source text in memory, builds the converted file in blocks and indexes the matches. **Esc** cancels the job. The read-only panels show corresponding fragments of the source and result. Use the page number or arrows to navigate. Pages contain up to 100 matches. Pages without matches can skip to the next hit. The summary counts cover the full document. Very long JSON paths are abbreviated in the table.

**Download** and **Copy** use the entire converted result. Prefer Download for large outputs because browsers and operating systems can limit clipboard size. The large-file mode reads text in the browser, exports UTF-8 and supports JSON up to 512 containers deep. Invalid JSON falls back to text scanning. Large files are omitted from browser storage. Clear the document to return to the editable panels.

Run `node regression.cjs --benchmark-time` with Playwright Core and Edge to time text and JSON conversion and the reverse conversion of ISO text. It creates temporary 50, 100 and 150 MiB files, checks match counts and verifies the downloaded content against generated expected values.

### `base64_tool.html`

Encodes and decodes text and files locally. Open or drop a file on the left to encode its bytes, or on the right to decode Base64. Download saves the complete conversion. Copy uses the complete encoded side, subject to browser clipboard limits.

Features:

- two editable panels
- automatic conversion while typing
- Base64 and Base64URL support
- optional padding on encode
- padded and unpadded decoding
- UTF-8-safe text workflows
- explicit decode error reporting
- saves the last edited side and options for ordinary text, then regenerates the other side on reload
- processes files and large pastes (at least 8,388,608 UTF-16 code units) in a worker with progress and cancellation via Esc
- shows a read-only paged preview for files and large pastes, with hex for binary files. Clear returns to editing. Only settings persist in this mode

Run `node regression.cjs --benchmark-base64` with Playwright Core and Edge to time both directions on 50, 100 and 150 MiB inputs. The test compares each full download byte for byte with Node.js output.

### `jwt_inspector.html`

Open, drop or paste one compact JWT to inspect it locally. The inspector does not verify signatures.

Features:

- parse token into header, payload, and signature
- editable decoded JSON for header and payload
- editable signature segment
- automatic token rebuild
- signature generation modes for local workflows
- malformed token and decode diagnostics
- simple `exp` status checks
- saves only the selected mode. Token contents and editable fields are cleared on reload

Tokens below 1 MiB open in the editable panels. Larger files and pastes open in read-only mode. The worker checks both JSON objects in chunks, reads the top-level `alg`, `typ` and `exp` fields and accepts up to 512 levels of nesting. Use the page controls to navigate each part separately. Download saves the complete token or selected part, including the original decoded JSON bytes. Press Esc to cancel processing or Clear to return to editing.

Run `node regression.cjs --benchmark-jwt` with Playwright Core and Edge to time inspection of synthetic 50, 100 and 150 MiB JWTs with a long string or an array of records. It verifies the size and SHA-256 digest of each token and payload download.

### `log_viewer.html`

Offline log inspection tool for large log files:
![Log Viewer screenshot 1](screenshots/log_viewer/1.png)

Supports filtering with regular expressions.
![Log Viewer screenshot 2](screenshots/log_viewer/2.png)

Open the continuation preview to inspect a stack trace in a separate dialog.
![Log Viewer screenshot 3](screenshots/log_viewer/3.png)

Features:

- open local files, paste text, drag and drop files
- worker-based parsing with progress updates
- support for common application and browser log formats
- multiline entry parsing
- line-level highlighting by log level
- include and exclude patterns matched against the original log lines
- regex search mode
- level filtering
- modal views for stack traces and multiline payloads
- virtualized rendering for large files
- refresh from disk for files opened through the File System Access picker
- overview rail / scroll map
- copy and export of filtered output

#### Large log files

From 8 MiB, the worker reads the source once and keeps the text with an index of entry offsets and levels. Search, level filters, overview markers and export run in the worker. The page requests the visible rows and a buffer on either side. Virtualization stays on for these logs. The header shows the matching and total entry counts.

The list previews up to 4,096 characters per line. Use the ellipsis on a long entry or the detail button on a continuation to read more. Large details are paged. Both filters and export use the complete entries, including stack frames. The clipboard can have size limits, so use Download for large selections.

Press **Esc** or the stop button to cancel large-file processing. This releases the worker and its index. **Parse log** reads the source again with the current filters. Use **Clear** to release the source as well. The tool saves filter settings only.

Run `node regression.cjs --benchmark-log` with Playwright Core and Edge to generate logs of approximately 50, 100 and 150 MiB. The benchmark checks entry counts and times opening, a literal match in a stack frame, a regular expression, resetting filters and hiding INFO. Filter timings exclude the typing delay. Temporary files are removed after the benchmark.
- persisted UI settings

## Examples

The [`examples`](./examples) directory contains supporting assets and sample material for some tools. For example, `examples/log_viewer` contains helper content for the log viewer workflow.

## How To Use

1. Open any tool HTML file directly in a browser.
2. Load a local file or paste content into the tool.
3. Work entirely in-browser. No server is required.

## Regression checks

The tools need no build step. For developer checks, use Node.js, Edge and `playwright-core`. Run `node regression.cjs` to exercise the local HTML files. Run `node regression.cjs --web` for an isolated browser simulation using session storage. Set `PLAYWRIGHT_CORE` to the installed package path if it is outside Node's module search path.

## Notes

- This repository intentionally favors simple distribution over framework tooling.
- Browser support is best in modern Chromium-based browsers, especially for features that refresh files directly from disk.
- Some tools persist UI state in `localStorage`.
