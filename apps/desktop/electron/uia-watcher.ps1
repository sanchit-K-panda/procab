param(
  [int]$IgnorePid = 0,
  [int]$IntervalMs = 420
)

$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @"
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Threading;

public static class ProcabWin32 {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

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
}
"@

# Dedicated background thread reads stdin without blocking .NET Framework 4.x SyncTextReader on the main UIA loop.
[ProcabWin32]::StartStdinReader()

$shell = New-Object -ComObject WScript.Shell
$textPattern = [System.Windows.Automation.TextPattern]::Pattern
$valuePattern = [System.Windows.Automation.ValuePattern]::Pattern
$editType = [System.Windows.Automation.ControlType]::Edit
$docType = [System.Windows.Automation.ControlType]::Document
$comboType = [System.Windows.Automation.ControlType]::ComboBox

$lastKey = ""
$lastText = ""

function Get-EditableText($el, $ctype, $rectHeight) {
  $vp = $null
  $hasVp = $el.TryGetCurrentPattern($valuePattern, [ref]$vp) -and ($vp -ne $null)
  if ($hasVp -and $vp.Current.IsReadOnly) {
    return $null
  }

  # Chromium/Electron root web pages expose as ControlType.Document with large height and no writable ValuePattern.
  # Only read ControlType.Document when it is a compact writable input box.
  if ($ctype -eq $docType) {
    if (-not $hasVp -or $vp.Current.IsReadOnly) { return $null }
    if ($rectHeight -gt 420 -or $rectHeight -le 0) { return $null }
  }

  $tp = $null
  if ($el.TryGetCurrentPattern($textPattern, [ref]$tp) -and $tp -ne $null) {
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
    if ($cmd.cmd -eq "keys") {
      $ok = $false
      try {
        $targetHwnd = [int64]$cmd.hwnd
        if ($targetHwnd -gt 0) {
          [ProcabWin32]::SetForegroundWindow([IntPtr]$targetHwnd) | Out-Null
          Start-Sleep -Milliseconds 40
        }
        $shell.SendKeys([string]$cmd.keys)
        $ok = $true
      } catch {
        $ok = $false
      }
      Emit-Json @{ type = "cmd_done"; id = [int]$cmd.id; ok = $ok }
    }
  } catch {}
}

$procCache = @{}

while ($true) {
  # Drain any pending Replace-In-Box commands first (<1 ms wake latency).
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

      # Skip Procab itself and password fields strictly.
      if ($elPid -ne 0 -and $elPid -ne $IgnorePid -and -not $cur.IsPassword) {
        $ctype = $cur.ControlType
        $isTextControl = ($ctype -eq $editType -or $ctype -eq $comboType -or $ctype -eq $docType)

        if ($isTextControl) {
          $rect = $cur.BoundingRectangle
          $rx = 0; $ry = 0; $rw = 0; $rh = 0
          if (-not [double]::IsInfinity($rect.X) -and -not [double]::IsNaN($rect.X)) {
            $rx = [int]$rect.X; $ry = [int]$rect.Y; $rw = [int]$rect.Width; $rh = [int]$rect.Height
          }

          $text = Get-EditableText $focused $ctype $rh
          if ($text -ne $null) {
            $procName = $procCache[$elPid]
            if (-not $procName) {
              $procObj = Get-Process -Id $elPid -ErrorAction SilentlyContinue
              if ($procObj -ne $null) {
                $procName = [string]$procObj.ProcessName
                $procCache[$elPid] = $procName
              } else {
                $procName = ""
              }
            }
            $hwnd = [int64][ProcabWin32]::GetForegroundWindow()
            $fieldName = [string]$cur.Name
            $key = "$elPid|$hwnd|$fieldName"
            if ($key -ne $lastKey -or $text -ne $lastText) {
              $lastKey = $key
              $lastText = $text
              Emit-Json @{
                type = "focus_text"
                pid = $elPid
                hwnd = $hwnd
                processName = $procName
                fieldName = $fieldName
                controlType = [string]$ctype.ProgrammaticName
                text = $text
                rect = @{ x = $rx; y = $ry; w = $rw; h = $rh }
              }
            }
          }
        }
      }
    }
  } catch {
    # Ignore transient UIA COM exceptions while windows close or switch.
  }

  [void][ProcabWin32]::InboxSignal.WaitOne($IntervalMs)
}
