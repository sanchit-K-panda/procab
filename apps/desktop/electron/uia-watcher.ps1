param(
  [int]$IgnorePid = 0,
  [int]$IntervalMs = 220
)

$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

# Cache compiled Win32 helper DLL in %TEMP% so subsequent launches boot in ~40 ms instead of ~2.3 s csc.exe compile.
$dllPath = Join-Path $env:TEMP "ProcabWin32_v5.dll"
$csharpSource = @"
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class ProcabWin32 {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("kernel32.dll")]
  public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")]
  public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion U;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  private const uint INPUT_KEYBOARD = 1;
  private const uint KEYEVENTF_KEYUP = 0x0002;
  private const ushort VK_CONTROL = 0x11;
  private const ushort VK_MENU = 0x12;
  private const ushort VK_A = 0x41;
  private const ushort VK_V = 0x56;
  private const int SW_RESTORE = 9;

  public static readonly ConcurrentQueue<string> Inbox = new ConcurrentQueue<string>();
  public static readonly AutoResetEvent InboxSignal = new AutoResetEvent(false);
  public static volatile bool StdinClosed = false;

  public static void StartStdinReader() {
    var t = new Thread(() => {
      try {
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          Inbox.Enqueue(line);
          InboxSignal.Set();
        }
      } catch {
      } finally {
        StdinClosed = true;
        InboxSignal.Set();
      }
    });
    t.IsBackground = true;
    t.Start();
  }

  public static int GetWindowPid(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return 0;
    uint pid;
    GetWindowThreadProcessId(hWnd, out pid);
    return (int)pid;
  }

  public static string ReadWindowTitle(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return "";
    var sb = new StringBuilder(512);
    int len = GetWindowText(hWnd, sb, sb.Capacity);
    return len > 0 ? sb.ToString() : "";
  }

  public static bool ForceActivateWindow(IntPtr targetHwnd) {
    if (targetHwnd == IntPtr.Zero) return false;
    if (IsIconic(targetHwnd)) {
      ShowWindow(targetHwnd, SW_RESTORE);
    }
    IntPtr fg = GetForegroundWindow();
    if (fg == targetHwnd) return true;

    uint dummy;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
    uint targetThread = GetWindowThreadProcessId(targetHwnd, out dummy);
    uint curThread = GetCurrentThreadId();
    bool attachedFg = false;
    bool attachedTarget = false;

    try {
      if (fgThread != 0 && fgThread != curThread) {
        attachedFg = AttachThreadInput(curThread, fgThread, true);
      }
      if (targetThread != 0 && targetThread != curThread) {
        attachedTarget = AttachThreadInput(curThread, targetThread, true);
      }
      BringWindowToTop(targetHwnd);
      bool ok = SetForegroundWindow(targetHwnd);
      if (!ok || GetForegroundWindow() != targetHwnd) {
        // Standard Win32 ALT-unlock fallback when ForegroundLockTimeout blocks background activation.
        keybd_event((byte)VK_MENU, 0, 0, UIntPtr.Zero);
        SetForegroundWindow(targetHwnd);
        keybd_event((byte)VK_MENU, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
      }
    } finally {
      if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
      if (attachedFg) AttachThreadInput(curThread, fgThread, false);
    }
    return GetForegroundWindow() == targetHwnd;
  }

  private static INPUT KeyInput(ushort vk, bool up) {
    var inp = new INPUT();
    inp.type = INPUT_KEYBOARD;
    inp.U.ki.wVk = vk;
    inp.U.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
    return inp;
  }

  public static bool SendCtrlChord(ushort keyVk) {
    var inputs = new INPUT[] {
      KeyInput(VK_CONTROL, false),
      KeyInput(keyVk, false),
      KeyInput(keyVk, true),
      KeyInput(VK_CONTROL, true)
    };
    uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    return sent == inputs.Length;
  }

  public static bool SendSelectAllAndPaste() {
    if (!SendCtrlChord(VK_A)) return false;
    Thread.Sleep(30);
    return SendCtrlChord(VK_V);
  }

  public static bool SendPasteOnly() {
    return SendCtrlChord(VK_V);
  }
}
"@

if (Test-Path $dllPath) {
  try {
    Add-Type -Path $dllPath -ErrorAction Stop
  } catch {
    Add-Type -TypeDefinition $csharpSource -ErrorAction SilentlyContinue
  }
} else {
  try {
    Add-Type -TypeDefinition $csharpSource -OutputAssembly $dllPath -ErrorAction Stop
    Add-Type -Path $dllPath -ErrorAction Stop
  } catch {
    Add-Type -TypeDefinition $csharpSource -ErrorAction SilentlyContinue
  }
}

[ProcabWin32]::StartStdinReader()

$textPattern = [System.Windows.Automation.TextPattern]::Pattern
$valuePattern = [System.Windows.Automation.ValuePattern]::Pattern
$isReadOnlyAttr = [System.Windows.Automation.TextPattern]::IsReadOnlyAttribute
$editType = [System.Windows.Automation.ControlType]::Edit
$docType = [System.Windows.Automation.ControlType]::Document
$comboType = [System.Windows.Automation.ControlType]::ComboBox
$windowType = [System.Windows.Automation.ControlType]::Window
$paneType = [System.Windows.Automation.ControlType]::Pane
$controlWalker = [System.Windows.Automation.TreeWalker]::ControlViewWalker

$lastKey = ""
$lastText = ""
$wasInEditable = $false
$lastTargetHwnd = [int64]0
$lastTargetElement = $null
$ignoreHwnds = New-Object 'System.Collections.Generic.HashSet[int64]'

function Resolve-EditableElement($el) {
  $node = $el
  for ($depth = 0; $depth -lt 4 -and $node -ne $null; $depth++) {
    try {
      $ct = $node.Current.ControlType
      if ($ct -eq $editType -or $ct -eq $comboType -or $ct -eq $docType) {
        return $node
      }
      if ($ct -eq $windowType -or $ct -eq $paneType) {
        return $null
      }
      $node = $controlWalker.GetParent($node)
    } catch {
      return $null
    }
  }
  return $null
}

function Get-EditableText($el, $ctype, $rectWidth, $rectHeight) {
  $vp = $null
  $hasVp = $el.TryGetCurrentPattern($valuePattern, [ref]$vp) -and ($vp -ne $null)
  if ($hasVp -and $vp.Current.IsReadOnly) {
    return $null
  }

  $tp = $null
  $hasTp = $el.TryGetCurrentPattern($textPattern, [ref]$tp) -and ($tp -ne $null)

  # Chromium/Electron root web pages expose as ControlType.Document with large height.
  # Allow compact focused Document editors (e.g. ChatGPT / Claude / Gemini ProseMirror) even without ValuePattern,
  # while strictly rejecting full-page documents and read-only frames.
  if ($ctype -eq $docType) {
    if ($rectHeight -le 0 -or $rectHeight -gt 420 -or $rectWidth -le 0) { return $null }
    if (-not $hasVp) {
      if (-not $hasTp) { return $null }
      if (-not $el.Current.IsEnabled -or -not $el.Current.IsKeyboardFocusable) { return $null }
      try {
        $ro = $tp.DocumentRange.GetAttributeValue($isReadOnlyAttr)
        if ($ro -eq $true) { return $null }
      } catch {}
    }
  }

  if ($hasTp) {
    try {
      $raw = $tp.DocumentRange.GetText(12000)
      if ($raw -ne $null) {
        $clean = $raw.Replace([string][char]0xFFFC, "").Replace("`r`n", "`n").Replace("`r", "`n").TrimEnd("`n", " ")
        return $clean
      }
    } catch {}
  }

  if ($hasVp) {
    try {
      $raw = $vp.Current.Value
      if ($raw -ne $null) {
        return $raw.Replace("`r`n", "`n").Replace("`r", "`n")
      }
      return ""
    } catch {}
  }

  return $null
}

function Emit-Json($obj) {
  $json = $obj | ConvertTo-Json -Compress -Depth 3
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
}

function Handle-Command($line) {
  if (-not $line) { return }
  try {
    $cmd = $line | ConvertFrom-Json
    if ($cmd.cmd -eq "ping") {
      Emit-Json @{ type = "cmd_done"; id = [int]$cmd.id; ok = $true }
      return
    }
    if ($cmd.cmd -eq "resync") {
      $script:lastKey = ""
      $script:lastText = ""
      return
    }
    if ($cmd.cmd -eq "ignore_hwnds") {
      $ignoreHwnds.Clear()
      if ($cmd.hwnds -ne $null) {
        foreach ($h in $cmd.hwnds) {
          $hv = [int64]$h
          if ($hv -gt 0) { [void]$ignoreHwnds.Add($hv) }
        }
      }
      return
    }
    if ($cmd.cmd -eq "keys") {
      $ok = $false
      try {
        $targetHwnd = [int64]$cmd.hwnd
        if ($targetHwnd -le 0) { $targetHwnd = $lastTargetHwnd }
        if ($targetHwnd -gt 0) {
          [void][ProcabWin32]::ForceActivateWindow([IntPtr]$targetHwnd)
          Start-Sleep -Milliseconds 35
          if ($lastTargetElement -ne $null -and $targetHwnd -eq $lastTargetHwnd) {
            try { $lastTargetElement.SetFocus() } catch {}
            Start-Sleep -Milliseconds 25
          }
        }
        $mode = [string]$cmd.keys
        if ($mode -eq "^a^v" -or $mode -eq "replace") {
          $ok = [ProcabWin32]::SendSelectAllAndPaste()
        } else {
          $ok = [ProcabWin32]::SendPasteOnly()
        }
        Start-Sleep -Milliseconds 40
      } catch {
        $ok = $false
      }
      Emit-Json @{ type = "cmd_done"; id = [int]$cmd.id; ok = $ok }
    }
  } catch {}
}

$procCache = @{}
$urlBarElCache = @{}
$browserProcRe = '^(?:chrome|msedge|brave|firefox|opera|arc|vivaldi|chromium)$'
$urlBarNameRe = '^(?:Address(?: and search)? bar|Omnibox|Search with .+ or enter address|Search or enter address|Location)$'

function ConvertTo-UrlHost($rawUrl) {
  if (-not $rawUrl) { return "" }
  $trimmed = ([string]$rawUrl).Trim()
  if (-not $trimmed) { return "" }
  if ($trimmed -match '^[a-zA-Z][a-zA-Z0-9+.-]*:' -and -not ($trimmed -match '^https?://')) {
    if (-not ($trimmed -match '^[a-zA-Z0-9.-]+:\d+(?:[/?#]|$)')) { return "" }
  }
  $cand = if ($trimmed -match '^https?://') { $trimmed } else { "https://$trimmed" }
  try {
    $uri = [System.Uri]$cand
    if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') { return "" }
    $h = $uri.Host.ToLower() -replace '^www\.', '' -replace '\.+$', ''
    if ($h -and ($h.Contains(".") -or $h -eq 'localhost')) { return $h }
  } catch {}
  return ""
}

function Test-InsideDocument($el, $root) {
  $node = $el
  for ($depth = 0; $depth -lt 10 -and $node -ne $null; $depth++) {
    try {
      $parent = $controlWalker.GetParent($node)
      if ($parent -eq $null -or $parent -eq $root) { return $false }
      if ($parent.Current.ControlType -eq $docType) { return $true }
      $node = $parent
    } catch {
      return $false
    }
  }
  return $false
}

function Get-BrowserUrlHost($hwnd, $winTitle, $procName) {
  if ($hwnd -le 0 -or -not ($procName -match $browserProcRe)) { return "" }

  # Reuse the cached chrome address-bar AutomationElement per HWND so tab switches and
  # SPA navigations with identical window titles always read the live URL value.
  $cachedEl = $urlBarElCache[$hwnd]
  if ($cachedEl -ne $null) {
    try {
      $vp = $null
      if ($cachedEl.TryGetCurrentPattern($valuePattern, [ref]$vp) -and $vp -ne $null) {
        return (ConvertTo-UrlHost $vp.Current.Value)
      }
    } catch {
      $urlBarElCache.Remove($hwnd)
    }
  }

  try {
    $root = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$hwnd)
    if ($root -ne $null) {
      $editCond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        $editType
      )
      $edits = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $editCond)
      foreach ($ed in $edits) {
        $name = ([string]$ed.Current.Name).Trim()
        if ($name -match $urlBarNameRe) {
          if (Test-InsideDocument $ed $root) { continue }
          $vp = $null
          if ($ed.TryGetCurrentPattern($valuePattern, [ref]$vp) -and $vp -ne $null) {
            if ($urlBarElCache.Count -gt 40) { $urlBarElCache.Clear() }
            $urlBarElCache[$hwnd] = $ed
            return (ConvertTo-UrlHost $vp.Current.Value)
          }
        }
      }
    }
  } catch {}
  return ""
}

Emit-Json @{ type = "ready" }

while ($true) {
  $cmdLine = $null
  while ([ProcabWin32]::Inbox.TryDequeue([ref]$cmdLine)) {
    Handle-Command $cmdLine
  }
  if ([ProcabWin32]::StdinClosed) { break }

  try {
    $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($focused -ne $null) {
      $cur = $focused.Current
      $elPid = [int]$cur.ProcessId
      $hwnd = [int64][ProcabWin32]::GetForegroundWindow()
      $fgPid = [ProcabWin32]::GetWindowPid([IntPtr]$hwnd)
      $winTitle = [ProcabWin32]::ReadWindowTitle([IntPtr]$hwnd)

      # Skip ONLY Procab's own windows (by PID, registered HWND, or exact case-sensitive window title)
      # and password fields — never match prefix regexes that falsely block editors/browsers titled "procab-v2".
      $isOwnProcab = (
        ($IgnorePid -gt 0 -and ($elPid -eq $IgnorePid -or $fgPid -eq $IgnorePid)) -or
        ($hwnd -gt 0 -and $ignoreHwnds.Contains($hwnd)) -or
        ($winTitle -ceq 'PROCAB — Crayon Prompt Studio') -or
        ($winTitle -ceq 'Procab Studio')
      )

      if ($isOwnProcab) {
        if ($wasInEditable) {
          $wasInEditable = $false
          $lastKey = ""
          $lastText = ""
          Emit-Json @{ type = "focus_blur" }
        }
      } elseif ($elPid -ne 0 -and -not $cur.IsPassword) {
        $targetEl = Resolve-EditableElement $focused
        if ($targetEl -ne $null) {
          $tCur = $targetEl.Current
          if (-not $tCur.IsPassword) {
            $ctype = $tCur.ControlType
            $rect = $tCur.BoundingRectangle
            $rx = 0; $ry = 0; $rw = 0; $rh = 0
            if (-not [double]::IsInfinity($rect.X) -and -not [double]::IsNaN($rect.X)) {
              $rx = [int]$rect.X; $ry = [int]$rect.Y; $rw = [int]$rect.Width; $rh = [int]$rect.Height
            }

            $text = Get-EditableText $targetEl $ctype $rw $rh
            if ($text -ne $null) {
              $wasInEditable = $true
              $lookupPid = if ($fgPid -gt 0) { $fgPid } else { $elPid }
              $procName = $procCache[$lookupPid]
              if (-not $procName) {
                $procObj = Get-Process -Id $lookupPid -ErrorAction SilentlyContinue
                if ($procObj -eq $null -and $elPid -ne $lookupPid) {
                  $procObj = Get-Process -Id $elPid -ErrorAction SilentlyContinue
                }
                if ($procObj -ne $null) {
                  $procName = [string]$procObj.ProcessName
                  $procCache[$lookupPid] = $procName
                } else {
                  $procName = ""
                }
              }
              $lastTargetHwnd = $hwnd
              $lastTargetElement = $targetEl
              $fieldName = [string]$tCur.Name
              $key = "$elPid|$hwnd|$fieldName|$winTitle"
              if ($key -ne $lastKey -or $text -ne $lastText) {
                $lastKey = $key
                $lastText = $text
                $urlHost = Get-BrowserUrlHost $hwnd $winTitle $procName
                Emit-Json @{
                  type = "focus_text"
                  pid = $elPid
                  hwnd = $hwnd
                  processName = $procName
                  windowTitle = $winTitle
                  urlHost = $urlHost
                  fieldName = $fieldName
                  controlType = [string]$ctype.ProgrammaticName
                  text = $text
                  rect = @{ x = $rx; y = $ry; w = $rw; h = $rh }
                }
              }
            } elseif ($wasInEditable) {
              $wasInEditable = $false
              $lastKey = ""
              $lastText = ""
              Emit-Json @{ type = "focus_blur" }
            }
          }
        } elseif ($wasInEditable) {
          $wasInEditable = $false
          $lastKey = ""
          $lastText = ""
          Emit-Json @{ type = "focus_blur" }
        }
      }
    }
  } catch {
    # Ignore transient UIA COM exceptions while windows close or switch.
  }

  [void][ProcabWin32]::InboxSignal.WaitOne($IntervalMs)
}
