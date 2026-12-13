@echo off
rem Looks up vendor websites and rebuilds the data for every page in the docs folder.
cd /d "%~dp0"
echo Checking vendor websites. The first run can take a few hours.
python red_flags.py --websites --data data || goto failed
echo Adding public records officers and agency websites...
python contract_extras.py || goto failed
echo Downloading Climate Commitment Act awards...
python cca.py || goto failed
echo.
echo Done. Open "docs\index.html" to see the results.
pause
exit /b

:failed
echo.
echo Something went wrong (see the messages above). The pages were not fully updated.
pause
