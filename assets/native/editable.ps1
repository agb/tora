$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$expectedHash = [Console]::ReadLine()
$expectedTarget = [Console]::ReadLine()
$element = [System.Windows.Automation.AutomationElement]::FocusedElement
if (!$element) { exit 1 }
$info = $element.Current
if ($info.ControlType -ne [System.Windows.Automation.ControlType]::Edit -or
    !$info.HasKeyboardFocus -or !$info.IsEnabled -or $info.IsPassword) { exit 1 }

$text = $element.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
$ranges = $text.GetSelection()
if ($ranges.Length -ne 1) { exit 1 }
$range = $ranges[0]
$readOnly = $range.GetAttributeValue([System.Windows.Automation.TextPattern]::IsReadOnlyAttribute)
if ($readOnly -isnot [bool] -or $readOnly) { exit 1 }
$selected = $range.GetText(10002).Trim().Replace("`r`n", "`n")
$digest = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($selected))
if ([Convert]::ToBase64String($digest) -cne $expectedHash) { exit 1 }
$identity = [string]$info.ProcessId + ':' + ($element.GetRuntimeId() -join '.')
if ($expectedTarget) {
  if ($identity -cne $expectedTarget) { exit 1 }
  $shell = New-Object -ComObject WScript.Shell
  if (!$element.Current.HasKeyboardFocus) { exit 1 }
  $shell.SendKeys('^v')
}
[Console]::WriteLine($identity)
