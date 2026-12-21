# Aevora File Shelf native lab

This is a standalone Phase 3 experiment. It uses Win32, OLE and lightweight GDI controls so the Windows drag-and-drop path can be measured independently of a browser runtime. The experiment retains no third-party implementation code. The product can translate the validated API contract into its Rust native widget engine later.

## Build and run

Execute on Windows with Visual Studio C++ desktop tools and the Windows SDK:

```powershell
.\build.cmd
.\build\file-shelf-test.exe --self-test
.\build\file-shelf-lab.exe
```

The test program runs a Unicode CF_HDROP round-trip, 50 direct OLE drop-target callback sequences, case-insensitive deduplication, move rejection, copy negotiation, cancellation and reference removal. For actual fixture files, provide four absolute paths: a file, a second file, a folder and the first file's case-variant duplicate.

The visual program can also accept explicit fixture paths on launch:

```powershell
.\build\file-shelf-lab.exe --add C:\lab\report.docx C:\lab\source.zip
```

Drag one or more files from a file manager to the panel. Select rows with Ctrl/Shift and drag selected rows, or hold and drag the **Drag all** button. Outgoing operations advertise only copy. The target application decides whether it accepts the drop. Removing or clearing rows removes only a path reference. Check paths reads local file attributes on demand and does not probe UNC paths. Double click opens the explicit file or directory.

## Measurements

```powershell
$prototype = Start-Process .\build\file-shelf-lab.exe -PassThru
.\sample.ps1 -PrototypePid $prototype.Id -OutputFile .\build\shelf.csv -Seconds 300 -Step 5
```

The sampler includes this process and its descendants, alongside the full Aevora process tree (including the service and WebView2 children). It records process private bytes, working set, available private working set, total-system-normalized CPU, threads, handles, GPU Engine counters when available, and read/write deltas. No working-set manipulation occurs. Use a new output file for each run.

## Boundary

The lab owns no installed component, startup entry, service, hook, timer or user-configuration file. It is closed when testing ends. The single session is held in memory and contains only path references. It validates COM data exchange and resource lower bounds. Persistent groups, native visual parity, a shared renderer, keyboard shortcut, shake detection, drag into external application matrices, system sleep, accessibility polish, and full DIY integration remain production implementation and acceptance work.

## Direct Shell target diagnostic

```powershell
.\test-shell-target.ps1 -OutputDirectory .\build\diagnostics
```

This creates two small disposable fixture files from separate directories and uses the real filesystem folder handler. The harness terminates only its own diagnostic process if it fails to return in 15 seconds and checks file hashes afterward. This direct-callback experiment is separate from the interactive OLE message loop. On the initial machine it timed out inside the folder's Drop callback; no copy was observed. Therefore external Explorer/browser/Office drag compatibility is still an acceptance item.
