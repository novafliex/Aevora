param(
  [Parameter(Mandatory=$true)][int]$ProcessId,
  [Parameter(Mandatory=$true)][string]$OutFile
)

# Captures the largest visible top-level window of a prototype process using
# PrintWindow(PW_RENDERFULLCONTENT). Read-only; does not move or focus windows.
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public static class ProtoCapture {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr FindLargest(uint targetPid) {
    IntPtr best = IntPtr.Zero; int bestArea = 0;
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == targetPid && IsWindowVisible(h)) {
        RECT r; if (GetWindowRect(h, out r)) {
          int area = (r.R - r.L) * (r.B - r.T);
          if (area > bestArea) { bestArea = area; best = h; }
        }
      }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static bool Capture(IntPtr hwnd, string path) {
    RECT r; if (!GetWindowRect(hwnd, out r)) return false;
    int w = r.R - r.L, h = r.B - r.T;
    if (w <= 0 || h <= 0) return false;
    using (var bmp = new System.Drawing.Bitmap(w, h)) {
      using (var g = System.Drawing.Graphics.FromImage(bmp)) {
        IntPtr hdc = g.GetHdc();
        try { PrintWindow(hwnd, hdc, 2); } finally { g.ReleaseHdc(hdc); }
      }
      bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
    }
    return true;
  }
}
'@

[ProtoCapture]::SetProcessDPIAware() | Out-Null
$hwnd = [ProtoCapture]::FindLargest([uint32]$ProcessId)
if ($hwnd -eq [IntPtr]::Zero) { Write-Error "No visible top-level window for PID $ProcessId"; exit 1 }
if (-not [ProtoCapture]::Capture($hwnd, $OutFile)) { Write-Error "PrintWindow failed"; exit 1 }
Write-Host "saved $OutFile"
