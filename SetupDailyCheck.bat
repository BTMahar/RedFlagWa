@echo off
rem Creates (or replaces) a Windows scheduled task that runs AutoUpdate.bat every day at 3:17 AM.
rem If the computer is off or asleep then, it runs as soon as it can afterward.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d='%~dp0'; $a=New-ScheduledTaskAction -Execute ($d+'AutoUpdate.bat') -WorkingDirectory $d; $t=New-ScheduledTaskTrigger -Daily -At '3:17AM'; $s=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3); Register-ScheduledTask -TaskName 'Red Flag WA data check' -Description 'Checks the state sites for new data and rebuilds the pages if there is any.' -Action $a -Trigger $t -Settings $s -Force | Out-Null; if ($?) { 'Daily check set up: every day at 3:17 AM.' } else { 'Could not set up the task.' }"
pause
