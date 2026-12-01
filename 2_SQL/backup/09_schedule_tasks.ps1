# Dang ky lich sao luu bang Windows Task Scheduler (chay PowerShell voi quyen Administrator)
$here = $PSScriptRoot
$rman = (Get-Command rman).Source
New-Item -ItemType Directory -Force "C:\backup\haui_weblog\rman" | Out-Null

$a0 = New-ScheduledTaskAction -Execute $rman -Argument ('target / cmdfile="{0}\03_rman_level0.rcv" log="C:\backup\haui_weblog\rman\level0.log" append' -f $here)
$t0 = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 01:00
Register-ScheduledTask -TaskName "WebLog Backup - RMAN Level0" -Action $a0 -Trigger $t0 -User "SYSTEM" -RunLevel Highest -Force

$a1 = New-ScheduledTaskAction -Execute $rman -Argument ('target / cmdfile="{0}\04_rman_level1.rcv" log="C:\backup\haui_weblog\rman\level1.log" append' -f $here)
$t1 = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday,Saturday -At 01:00
Register-ScheduledTask -TaskName "WebLog Backup - RMAN Level1" -Action $a1 -Trigger $t1 -User "SYSTEM" -RunLevel Highest -Force

$a2 = New-ScheduledTaskAction -Execute "powershell.exe" -Argument ('-ExecutionPolicy Bypass -File "{0}\07_expdp_schema.ps1"' -f $here)
$t2 = New-ScheduledTaskTrigger -Daily -At 02:00
Register-ScheduledTask -TaskName "WebLog Backup - Data Pump" -Action $a2 -Trigger $t2 -User "SYSTEM" -RunLevel Highest -Force

Get-ScheduledTask | Where-Object TaskName -like "WebLog Backup*" | Format-Table TaskName, State
