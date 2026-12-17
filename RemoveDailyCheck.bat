@echo off
rem Removes the daily scheduled task that SetupDailyCheck.bat created.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Unregister-ScheduledTask -TaskName 'Red Flag WA data check' -Confirm:$false; if ($?) { 'Daily check removed.' }"
pause
